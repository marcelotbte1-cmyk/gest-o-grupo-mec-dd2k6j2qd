import * as XLSX from 'xlsx'
import pb from '@/lib/pocketbase/client'
import type {
  Loja,
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  MarcaDespesa,
  ClassificacaoDespesa,
  DespesaLancamento,
  TipoDespesaLancamento,
  DespesaParcela,
  StatusDespesaParcela,
} from '@/types'
import { somarDataVencimento } from './despesas'

// ==========================================
// TIPOS DO PARSER DE DESPESAS E BOLETOS (ARQUIVO 1.DESPESAS E BOLETOS)
// ==========================================

export type TipoAbaImportada = 'DESPESAS' | 'BOLETOS'

export interface ItemLancamentoImportado {
  tipoAba: TipoAbaImportada
  abaNome: string
  lojaCodigo: string // ex: "L1", "L11"
  lojaId: string
  lojaNome: string
  data: string // YYYY-MM-DD
  competencia: string // YYYY-MM
  ano: number
  mes: number
  classificacao: ClassificacaoDespesa // 'CMV' | 'Despesa'
  grupoNome?: string
  grupoId?: string
  descricaoNome?: string
  descricaoId?: string
  fornecedorNomeOriginal?: string
  fornecedorNomePadronizado?: string
  fornecedorId?: string
  valor: number
  observacao?: string
  // Dados de boleto / parcelamento
  dataVencimento?: string // YYYY-MM-DD
  dataPagamento?: string // YYYY-MM-DD se liquidado
  statusParcela?: 'Pendente' | 'Paga'
  numeroParcela?: number
  totalParcelas?: number
  identificadorParcela?: string
  // Deduplicação idempotente
  chaveDedup: string
  ehDuplicado?: boolean
  motivoDuplicado?: string
  erro?: string
}

export type StatusAbaImportada = 'importada' | 'aba_ignorada'

export interface ResumoAbaImportada {
  nome: string
  tipo: TipoAbaImportada | 'IGNORADA'
  lojaCodigo: string
  lojaEncontrada: boolean
  linhasLidas: number
  linhasValidas: number
  linhasDuplicadas: number
  linhasErros: number
  totalValor: number
  status?: StatusAbaImportada
  motivoIgnorada?: string
}

export interface ResultadoParseDespesasEBoletos {
  sucesso: boolean
  resumosAbas: ResumoAbaImportada[]
  lancamentosValidos: ItemLancamentoImportado[]
  lancamentosDuplicados: ItemLancamentoImportado[]
  erros: string[]
  avisos: string[]
  totalLido: number
  totalValido: number
  totalDuplicado: number
  totalValorValido: number
  fornecedoresDetectados: string[]
}

export interface DetalheLojaGravacao {
  corrigidos: number
  removidos: number
  criados: number
  pendentesCorrigidos: number
  erros: number
  orfaosApoioRemovidos?: number
}

export interface ResultadoGravacaoDespesasEBoletos {
  sucesso: boolean
  lancamentosCriados: number
  lancamentosAtualizados: number
  parcelasCriadas: number
  parcelasAtualizadas: number
  fornecedoresCriados: number
  duplicadosIgnorados: number
  errosPorLinha: string[]
  orfãosRemovidos?: number
  duplicadosRemovidos?: number
  pendentesCorrigidos?: number
  orfaosSalariosCarollucasRemovidos?: number
  fornecedoresApoioRemovidos?: number
  detalhesPorLoja?: Record<string, DetalheLojaGravacao>
}

// ==========================================
// FUNÇÕES UTILITÁRIAS DE NORMALIZAÇÃO
// ==========================================

/**
 * Remove acentos, pontuação excessiva, espaços múltiplos e converte para maiúsculo
 */
export function normalizarNomeFornecedor(texto: any): string {
  if (texto === undefined || texto === null) return ''
  return String(texto)
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

/**
 * Remove acentos, converte para minúsculo e sem espaços supérfluos
 */
export function normalizarTexto(texto: any): string {
  if (texto === undefined || texto === null) return ''
  return String(texto)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

/**
 * Normaliza número monetário pt-BR de forma segura
 */
export function parseNumeroSeguro(val: any): number {
  if (val === undefined || val === null) return 0
  if (typeof val === 'number') {
    return isNaN(val) ? 0 : Math.round(val * 100) / 100
  }
  const str = String(val).trim()
  if (!str) return 0
  // Descarta erros de fórmula do Excel
  if (
    str.startsWith('#') ||
    str.includes('#REF!') ||
    str.includes('#VALUE!') ||
    str.includes('#N/A')
  ) {
    return 0
  }
  const limpo = str.replace(/[R$\s]/g, '')
  if (limpo.includes(',')) {
    const comPonto = limpo.replace(/\./g, '').replace(',', '.')
    const parsed = parseFloat(comPonto)
    return isNaN(parsed) ? 0 : Math.round(parsed * 100) / 100
  }
  const parsed = parseFloat(limpo)
  return isNaN(parsed) ? 0 : Math.round(parsed * 100) / 100
}

/**
 * Converte data (Excel serial, Date, ISO, DD/MM/AAAA) em "YYYY-MM-DD"
 */
export function parseDataPlanilha(val: any): string {
  if (val === undefined || val === null) return ''
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return ''
    const y = val.getFullYear()
    const m = String(val.getMonth() + 1).padStart(2, '0')
    const d = String(val.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  if (typeof val === 'number' && val > 30000 && val < 60000) {
    // Atenção: em alguns fusos e precisão, somamos meio dia (12h) para evitar cair no dia anterior
    const dateObj = new Date(Math.round((val - 25569) * 86400 * 1000) + 43200000)
    const y = dateObj.getUTCFullYear()
    const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0')
    const d = String(dateObj.getUTCDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  const str = String(val).trim()
  if (!str) return ''
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.substring(0, 10)
  }
  if (/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(str)) {
    const partes = str.split('/')
    const dia = partes[0].padStart(2, '0')
    const mes = partes[1].padStart(2, '0')
    let ano = partes[2]
    if (ano.length === 2) {
      ano = parseInt(ano, 10) > 70 ? `19${ano}` : `20${ano}`
    }
    return `${ano}-${mes}-${dia}`
  }
  return ''
}

/**
 * Converte cabeçalho de competência em "YYYY-MM" (ou null se inválido)
 * Ex: Date("2026-01-01"), serial Excel ~46023, "2026-01-01", "jan/26", "01/2026", "2026-01"
 */
export function parseCompetenciaHeader(val: any): string | null {
  if (val === undefined || val === null) return null
  const dataIso = parseDataPlanilha(val)
  if (dataIso && /^\d{4}-\d{2}/.test(dataIso)) {
    return dataIso.substring(0, 7)
  }

  const str = normalizarTexto(val)
  if (!str) return null

  // Padrão YYYY-MM
  const matchIso = str.match(/(\d{4})[-/](\d{1,2})/)
  if (matchIso) {
    const a = matchIso[1]
    const m = matchIso[2].padStart(2, '0')
    return `${a}-${m}`
  }

  // Padrão MM/YYYY ou MM-YYYY
  const matchMesAno = str.match(/(\d{1,2})[-/](\d{4})/)
  if (matchMesAno) {
    const m = matchMesAno[1].padStart(2, '0')
    const a = matchMesAno[2]
    return `${a}-${m}`
  }

  // Padrão nome do mês + ano, ex: "jan/26", "jan/2026", "janeiro 2026", "fev/26", "set/25", "jun/26"
  const mesesMap: [RegExp, string][] = [
    [/\b(jan|janeiro)\b|jan[/\-_ ]/i, '01'],
    [/\b(fev|fevereiro)\b|fev[/\-_ ]/i, '02'],
    [/\b(mar|marco|março)\b|mar[/\-_ ]/i, '03'],
    [/\b(abr|abril)\b|abr[/\-_ ]/i, '04'],
    [/\b(mai|maio)\b|mai[/\-_ ]/i, '05'],
    [/\b(jun|junho)\b|jun[/\-_ ]/i, '06'],
    [/\b(jul|julho)\b|jul[/\-_ ]/i, '07'],
    [/\b(ago|agosto)\b|ago[/\-_ ]/i, '08'],
    [/\b(set|setembro)\b|set[/\-_ ]/i, '09'],
    [/\b(out|outubro)\b|out[/\-_ ]/i, '10'],
    [/\b(nov|novembro)\b|nov[/\-_ ]/i, '11'],
    [/\b(dez|dezembro)\b|dez[/\-_ ]/i, '12'],
  ]

  for (const [regex, mesNum] of mesesMap) {
    if (regex.test(str)) {
      const matchAno = str.match(/\b(20\d{2}|\d{2})\b/)
      if (matchAno) {
        let a = matchAno[1]
        if (a.length === 2) {
          const nAno = parseInt(a, 10)
          a = nAno >= 70 ? `19${a}` : `20${a}`
        }
        return `${a}-${mesNum}`
      }
      // Se não veio o ano explícito mas veio mês (ex: "jan"), pode assumir ano padrão 2026 se estiver em contexto?
      // Melhor retornar nulo se não achou ano.
    }
  }

  return null
}

/**
 * Extrai o código da loja ("L1", "L2"..."L11") a partir do nome da aba
 * Ex: "DESPESAS - L1" -> "L1", "DESPESAS L11" -> "L11", "BOLETOS - L8" -> "L8"
 */
export function extrairCodigoLojaDoNomeAba(abaNome: string): string | null {
  const norm = abaNome.toUpperCase().replace(/\s+/g, ' ').trim()
  const match = norm.match(/\bL([0-9]{1,2})\b/)
  if (match) {
    const num = parseInt(match[1], 10)
    if (num >= 1 && num <= 11) {
      return `L${num}`
    }
  }
  return null
}

/**
 * Identifica o tipo de aba ("DESPESAS" ou "BOLETOS") ou null se for outra
 */
/**
 * Detecta se a aba é de salários/folha (com ou sem acento, variações de espaçamento)
 * Ex: "SALARIOS", "SALÁRIOS", "SALARIO", "SALÁRIO", "FOLHA SALARIAL", etc.
 */
export function isAbaSalarios(abaNome: string): boolean {
  const norm = normalizarTexto(abaNome)
  const semEspacos = norm.replace(/[^a-z0-9]/g, '')
  return (
    norm.includes('salario') ||
    norm.includes('salarios') ||
    semEspacos.includes('salario') ||
    semEspacos.includes('salarios')
  )
}

/**
 * Detecta se a aba é CAROLLUCAS (com ou sem acento, caixa alta/baixa, espaços extras, variações de grafia)
 * Ex: "CAROLLUCAS", "Carollucas", "CAROL LUCAS", "Carol Lucas", "CAROLUCAS", etc.
 */
export function isAbaCarolLucas(abaNome: string): boolean {
  const norm = normalizarTexto(abaNome)
  const semEspacos = norm.replace(/[^a-z0-9]/g, '')
  return (
    semEspacos.includes('carollucas') ||
    semEspacos.includes('carolucas') ||
    (norm.includes('carol') && norm.includes('lucas'))
  )
}

/**
 * Identifica se a aba é material de apoio a ser TOTALMENTE ignorado
 * (SALARIOS e CAROLLUCAS).
 */
export function isAbaIgnoradaApoio(abaNome: string): {
  ignorada: boolean
  motivo?: string
} {
  if (isAbaSalarios(abaNome)) {
    return {
      ignorada: true,
      motivo: 'aba ignorada (aba SALARIOS desconsiderada — material de apoio)',
    }
  }
  if (isAbaCarolLucas(abaNome)) {
    return {
      ignorada: true,
      motivo: 'aba ignorada (aba CAROLLUCAS desconsiderada — material de apoio)',
    }
  }
  return { ignorada: false }
}

/**
 * Identifica o tipo de aba ("DESPESAS" ou "BOLETOS") ou null se for outra
 */
export function identificarTipoAba(abaNome: string): TipoAbaImportada | null {
  const norm = normalizarTexto(abaNome)
  // Se for aba de apoio ignorada (SALARIOS, CAROLLUCAS), não identifica como DESPESAS nem BOLETOS
  if (isAbaIgnoradaApoio(abaNome).ignorada) {
    return null
  }
  if (norm.startsWith('despesa') || norm.includes('despesas')) {
    return 'DESPESAS'
  }
  if (norm.startsWith('boleto') || norm.includes('boletos')) {
    return 'BOLETOS'
  }
  return null
}

/**
 * Encontra objeto da loja pelo código "Lx" (L1...L11), casando com codigo ("Loja 01", "L01", etc.) ou apelidos
 */
export function casarLojaPorCodigo(codigoLx: string, lojas: Loja[]): Loja | null {
  if (!codigoLx) return null
  const numLx = parseInt(codigoLx.replace(/\D/g, ''), 10)
  if (isNaN(numLx)) return null

  const formatoDoisDigitos = `Loja ${String(numLx).padStart(2, '0')}` // "Loja 01"
  const formatoLZero = `L${String(numLx).padStart(2, '0')}` // "L01"
  const formatoLSimples = `L${numLx}` // "L1"

  for (const loja of lojas) {
    if (
      loja.codigo === formatoDoisDigitos ||
      loja.codigo === formatoLZero ||
      loja.codigo === formatoLSimples
    ) {
      return loja
    }
    if (Array.isArray(loja.apelidos)) {
      for (const ap of loja.apelidos) {
        const apNorm = String(ap).trim().toUpperCase()
        if (
          apNorm === formatoLSimples ||
          apNorm === formatoLZero ||
          apNorm === formatoDoisDigitos
        ) {
          return loja
        }
      }
    }
  }

  // Busca permissiva pelo número contido no código
  for (const loja of lojas) {
    const num = parseInt(loja.codigo.replace(/\D/g, ''), 10)
    if (num === numLx) return loja
  }

  return null
}

/**
 * Classificação inferida CMV × Despesa:
 * - Compras de mercadoria / insumos / matéria-prima / produtos p/ revenda -> CMV
 * - Serviços, ocupação, tarifas, pessoal, impostos, manutenção, etc. -> Despesa
 */
export function inferirClassificacao(
  grupoOuDescricao: string,
  tipoAba: TipoAbaImportada,
): ClassificacaoDespesa {
  const norm = normalizarTexto(grupoOuDescricao)
  // Palavras-chave inequívocas de CMV
  if (
    norm.includes('mercadoria') ||
    norm.includes('insumo') ||
    norm.includes('materia prima') ||
    norm.includes('produto para revenda') ||
    norm.includes('compra de produto') ||
    norm.includes('fornecedor cmv') ||
    norm.includes('embalagem vendavel')
  ) {
    return 'CMV'
  }

  // Em abas de DESPESAS com grupos estruturados de ocupação/serviços/pessoal:
  if (
    norm.includes('servico') ||
    norm.includes('financeir') ||
    norm.includes('divulgacao') ||
    norm.includes('funcionario') ||
    norm.includes('imposto') ||
    norm.includes('ocupacao') ||
    norm.includes('manutencao') ||
    norm.includes('taxas') ||
    norm.includes('transporte') ||
    norm.includes('nao vendaveis') ||
    norm.includes('materiais') ||
    norm.includes('agua') ||
    norm.includes('energia') ||
    norm.includes('aluguel')
  ) {
    return 'Despesa'
  }

  // Por padrão: abas de despesas são 'Despesa'; boletos por padrão são 'CMV' se forem mercadorias, senão 'Despesa'
  return tipoAba === 'BOLETOS' ? 'CMV' : 'Despesa'
}

/**
 * Extrai informações de parcela a partir de texto (ex: "1/3", "Parcela 2 de 5", "PARC 02/03", etc.)
 */
export function extrairInfoParcela(texto: any): {
  numero: number
  total: number
  identificador: string
} | null {
  if (texto === undefined || texto === null) return null
  const str = String(texto).trim()
  if (!str) return null

  // Padrão 1/3, 02/05
  const matchBarra = str.match(/(\d{1,2})\s*[/]\s*(\d{1,2})/)
  if (matchBarra) {
    const num = parseInt(matchBarra[1], 10)
    const tot = parseInt(matchBarra[2], 10)
    if (num > 0 && tot >= num && tot <= 12) {
      return { numero: num, total: tot, identificador: `${num}/${tot}` }
    }
  }

  // Padrão "Parcela 2 de 5" ou "Parc 2 de 5"
  const matchDe = str.match(/parc(?:ela)?\s*(\d{1,2})\s*de\s*(\d{1,2})/i)
  if (matchDe) {
    const num = parseInt(matchDe[1], 10)
    const tot = parseInt(matchDe[2], 10)
    if (num > 0 && tot >= num && tot <= 12) {
      return { numero: num, total: tot, identificador: `${num}/${tot}` }
    }
  }

  return null
}

/**
 * Gera uma chave única idempotente para deduplicação:
 * chave = `${loja_id}_${fornecedorOuDescricaoNormalizado}_${data}_${parcela}_${valorCentavos}`
 */
export function gerarChaveDeduplicacao(item: {
  lojaId: string
  identificadorItem: string // fornecedor ou descrição normalizada
  data: string // YYYY-MM-DD
  parcela?: string // "1/3" ou "1/1"
  valor: number
}): string {
  const normId = normalizarTexto(item.identificadorItem)
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 30)
  const dataIso = (item.data || '').slice(0, 10)
  const parc = (item.parcela || '1/1').replace(/\s+/g, '')
  const centavos = Math.round((item.valor || 0) * 100)
  return `${item.lojaId}_${normId}_${dataIso}_${parc}_${centavos}`
}

// ==========================================
// PARSER PRINCIPAL DO WORKBOOK
// ==========================================

export function obterMesCorrenteISO(): string {
  return new Date().toISOString().slice(0, 7)
}

export function parseDespesasEBoletosWorkbook(
  workbook: XLSX.WorkBook,
  lojasExistentes: Loja[],
  fornecedoresExistentes: DespesaFornecedor[] = [],
  gruposExistentes: DespesaGrupo[] = [],
  descricoesExistentes: DespesaDescricao[] = [],
  mesReferenciaAtual?: string,
): ResultadoParseDespesasEBoletos {
  const mesCorrenteRef = mesReferenciaAtual || obterMesCorrenteISO()
  const resumosAbas: ResumoAbaImportada[] = []
  const lancamentosValidos: ItemLancamentoImportado[] = []
  const lancamentosDuplicados: ItemLancamentoImportado[] = []
  const erros: string[] = []
  const avisos: string[] = []
  const fornecedoresDetectadosSet = new Set<string>()

  // Mapas para resolução rápida de dados cadastrados
  const mapaFornecedoresPorNome = new Map<string, DespesaFornecedor>()
  for (const f of fornecedoresExistentes) {
    const key = normalizarNomeFornecedor(f.nome_padronizado)
    if (key) mapaFornecedoresPorNome.set(key, f)
  }

  const mapaGruposPorNome = new Map<string, DespesaGrupo>()
  for (const g of gruposExistentes) {
    const key = normalizarTexto(g.nome)
    if (key) mapaGruposPorNome.set(key, g)
  }

  const mapaDescricoesPorNome = new Map<string, DespesaDescricao>()
  for (const d of descricoesExistentes) {
    const key = normalizarTexto(d.descricao_padronizada)
    if (key) mapaDescricoesPorNome.set(key, d)
  }

  // Chaves já acumuladas dentro do próprio lote para evitar duplicatas internas
  const chavesDoLote = new Set<string>()

  for (const sheetName of workbook.SheetNames) {
    // (1) DESCONSIDERAR COMPLETAMENTE AS ABAS "SALARIOS" E "CAROLLUCAS":
    // São material de apoio que só alimenta outras abas e NÃO devem gerar NENHUM lançamento
    // (nem despesa, nem boleto, nem fornecedor). Reconhecimento por similaridade.
    // No relatório/resumo do modal, listá-las apenas como "aba ignorada".
    const checkApoio = isAbaIgnoradaApoio(sheetName)
    if (checkApoio.ignorada) {
      resumosAbas.push({
        nome: sheetName,
        tipo: 'IGNORADA',
        lojaCodigo: extrairCodigoLojaDoNomeAba(sheetName) || '—',
        lojaEncontrada: false,
        linhasLidas: 0,
        linhasValidas: 0,
        linhasDuplicadas: 0,
        linhasErros: 0,
        totalValor: 0,
        status: 'aba_ignorada',
        motivoIgnorada: checkApoio.motivo || 'aba ignorada (material de apoio desconsiderado)',
      })
      continue
    }

    const tipoAba = identificarTipoAba(sheetName)
    if (!tipoAba) {
      // Ignora abas que não sejam nem DESPESAS nem BOLETOS (ex: "Resumo", "Instruções", etc.)
      continue
    }

    const codigoLx = extrairCodigoLojaDoNomeAba(sheetName)
    if (!codigoLx) {
      avisos.push(`Aba "${sheetName}" ignorada: código de loja (L1–L11) não identificado no nome.`)
      continue
    }

    const lojaObj = casarLojaPorCodigo(codigoLx, lojasExistentes)
    if (!lojaObj) {
      avisos.push(
        `Aba "${sheetName}" ignorada: loja "${codigoLx}" não encontrada no cadastro do sistema.`,
      )
      continue
    }

    const sheet = workbook.Sheets[sheetName]
    if (!sheet) continue

    const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null })
    if (rows.length === 0) {
      avisos.push(`Aba "${sheetName}" vazia.`)
      continue
    }

    let linhasLidasAba = 0
    let linhasValidasAba = 0
    let linhasDuplicadasAba = 0
    let linhasErrosAba = 0
    let totalValorAba = 0

    // -------------------------------------------------------------
    // CASO A: ABA DESPESAS (Estrutura Matricial)
    // Linha × Coluna de Competência (>= jan/2026: 2026-01-01...)
    // -------------------------------------------------------------
    if (tipoAba === 'DESPESAS') {
      // 1. Localizar linha de cabeçalho
      let headerRowIdx = -1
      let colGrupo = -1
      let colDescricao = -1
      let colCod = -1
      const colunasCompetencias: { colIdx: number; competencia: string; dataIso: string }[] = []

      // Varre as primeiras 20 linhas para encontrar o cabeçalho
      for (let r = 0; r < Math.min(rows.length, 20); r++) {
        const row = rows[r]
        if (!Array.isArray(row)) continue

        let cGrupo = -1
        let cDesc = -1
        let cCod = -1
        const comps: { colIdx: number; competencia: string; dataIso: string }[] = []

        row.forEach((cell, idx) => {
          const norm = normalizarTexto(cell)
          if (!norm) return

          if (norm.includes('grupo') || norm.includes('grupo de despesas')) {
            cGrupo = idx
          } else if (
            norm === 'despesas' ||
            norm === 'despesa' ||
            norm.includes('descricao') ||
            norm.includes('subcodigo')
          ) {
            // Se encontrar 'despesas' exata, prioriza como descrição
            if (cDesc < 0 || norm === 'despesas') {
              cDesc = idx
            }
          } else if (norm === 'cod.' || norm === 'cod' || norm === 'codigo') {
            cCod = idx
          } else {
            // Testa se a coluna é uma competência de data
            const comp = parseCompetenciaHeader(cell)
            if (comp) {
              const [anoStr] = comp.split('-')
              const ano = parseInt(anoStr, 10)
              // FILTRO TEMPORAL: SOMENTE competências >= jan/2026
              if (ano >= 2026) {
                const dataIso = `${comp}-01`
                comps.push({ colIdx: idx, competencia: comp, dataIso })
              }
            }
          }
        })

        if ((cGrupo >= 0 || cDesc >= 0) && comps.length > 0) {
          headerRowIdx = r
          colGrupo = cGrupo >= 0 ? cGrupo : 1
          colDescricao = cDesc >= 0 ? cDesc : 2
          colCod = cCod >= 0 ? cCod : 0
          colunasCompetencias.push(...comps)
          break
        }
      }

      if (headerRowIdx < 0 || colunasCompetencias.length === 0) {
        avisos.push(
          `Aba "${sheetName}" (DESPESAS): cabeçalho matricial com competências >= 2026 não identificado.`,
        )
        continue
      }

      // Regra (1): L01, L02, L04, L05, L07, L08, L09 e L10 -> Grupo na COLUNA B (índice 1).
      // L03, L06 e L11 -> Linhas azuis = somatório do subgrupo.
      const isLayoutAzul = codigoLx === 'L3' || codigoLx === 'L6' || codigoLx === 'L11'

      // 2. Itera sobre as linhas de dados da matriz
      let grupoAtual = ''
      for (let r = headerRowIdx + 1; r < rows.length; r++) {
        linhasLidasAba++
        const row = rows[r]
        if (!Array.isArray(row) || row.length === 0) continue

        let rawGrupo = ''
        let rawDesc = ''

        if (!isLayoutAzul) {
          // Layout L01, L02, L04, L05, L07, L08, L09, L10:
          // Grupo de despesas na COLUNA B de cada linha, gravado em cada lançamento
          const colB = colGrupo >= 0 ? colGrupo : 1
          const colC = colDescricao >= 0 ? colDescricao : 2
          const cellB =
            row[colB] !== undefined && row[colB] !== null ? String(row[colB]).trim() : ''
          const cellC =
            row[colC] !== undefined && row[colC] !== null ? String(row[colC]).trim() : ''
          const cellA = row[0] !== undefined && row[0] !== null ? String(row[0]).trim() : ''

          rawGrupo = cellB
          if (
            rawGrupo &&
            !rawGrupo.toUpperCase().startsWith('TOTAL') &&
            !rawGrupo.toUpperCase().startsWith('SUBTOTAL')
          ) {
            grupoAtual = rawGrupo
          }

          rawDesc = cellC || cellB || cellA
        } else {
          // Layout L03, L06, L11:
          // LINHAS AZUIS = somatório do subgrupo: a linha azul define o grupo dos itens abaixo dela e NUNCA vira lançamento!
          // Exemplo comprovado: L6 jan/2026 com "IMPOSTOS" e "SIMPLES" ambos R$ 4.532,36.
          // A linha "IMPOSTOS" é a linha azul (subgrupo somatório), "SIMPLES" é o item.
          const colDesc = colDescricao >= 0 ? colDescricao : 1
          const cell0 = row[0] !== undefined && row[0] !== null ? String(row[0]).trim() : ''
          const cellDesc =
            row[colDesc] !== undefined && row[colDesc] !== null ? String(row[colDesc]).trim() : ''
          const textoLinha = (cellDesc || cell0).trim()

          // Verifica se a célula do sheet possui cor azul no estilo
          let ehLinhaAzulEstilo = false
          try {
            const cellRef0 = XLSX.utils.encode_cell({ r, c: 0 })
            const cellRefDesc = XLSX.utils.encode_cell({ r, c: colDesc })
            const cObj0 = sheet[cellRef0]
            const cObjDesc = sheet[cellRefDesc]
            const fill0 = cObj0?.s?.fill?.fgColor?.rgb || cObj0?.s?.fill?.bgColor?.rgb || ''
            const fillDesc =
              cObjDesc?.s?.fill?.fgColor?.rgb || cObjDesc?.s?.fill?.bgColor?.rgb || ''
            if (
              (fill0 &&
                (fill0.startsWith('00') ||
                  fill0.startsWith('1B') ||
                  fill0.startsWith('2E') ||
                  fill0.startsWith('3') ||
                  fill0.startsWith('4F') ||
                  fill0.startsWith('5B') ||
                  fill0.startsWith('6') ||
                  fill0.startsWith('7') ||
                  fill0.startsWith('8E') ||
                  fill0.startsWith('9B') ||
                  fill0.startsWith('B0') ||
                  fill0.startsWith('C0') ||
                  fill0.startsWith('D9'))) ||
              (fillDesc &&
                (fillDesc.startsWith('00') ||
                  fillDesc.startsWith('1B') ||
                  fillDesc.startsWith('2E') ||
                  fillDesc.startsWith('3') ||
                  fillDesc.startsWith('4F') ||
                  fillDesc.startsWith('5B') ||
                  fillDesc.startsWith('6') ||
                  fillDesc.startsWith('7') ||
                  fillDesc.startsWith('8E') ||
                  fillDesc.startsWith('9B') ||
                  fillDesc.startsWith('B0') ||
                  fillDesc.startsWith('C0') ||
                  fillDesc.startsWith('D9')))
            ) {
              ehLinhaAzulEstilo = true
            }
          } catch {
            /* ignore style check fallback */
          }

          const normTexto = normalizarTexto(textoLinha)
          const ehSubgrupoNome =
            normTexto === 'impostos' ||
            normTexto === 'ocupacao' ||
            normTexto === 'ocupacao da loja' ||
            normTexto === 'servicos' ||
            normTexto === 'servicos tomados' ||
            normTexto === 'pessoal' ||
            normTexto === 'encargos' ||
            normTexto === 'financeiro' ||
            normTexto === 'despesas financeiras' ||
            normTexto === 'consumo' ||
            normTexto === 'materiais de consumo' ||
            normTexto === 'manutencao' ||
            normTexto === 'taxas' ||
            normTexto === 'marketing' ||
            normTexto === 'divulgacao' ||
            normTexto === 'despesas com veiculos' ||
            normTexto === 'custos de ocupacao' ||
            normTexto === 'custo de ocupacao' ||
            normTexto === 'despesas operacionais' ||
            normTexto === 'despesas administrativas' ||
            normTexto === 'ti e sistemas' ||
            normTexto === 'telefonia e internet'

          // Linha azul define o grupo para os itens seguintes e NUNCA vira lançamento
          if (ehLinhaAzulEstilo || ehSubgrupoNome) {
            grupoAtual = textoLinha
            continue
          }

          rawDesc = textoLinha
        }

        if (!rawDesc) continue
        const normDesc = normalizarTexto(rawDesc)
        if (
          normDesc.startsWith('total') ||
          normDesc.startsWith('subtotal') ||
          normDesc.includes('total geral') ||
          normDesc.includes('somatorio') ||
          normDesc === 'cod.' ||
          normDesc === 'despesas' ||
          normDesc === 'descricao' ||
          normDesc === 'grupo de despesas'
        ) {
          // Ignora subtotais e cabeçalhos repetidos
          continue
        }

        // Descrição textual padronizada e Fornecedor normalizado a partir da descrição
        const descricaoPadronizada = rawDesc.trim()
        const grupoNomeEfetivo = (grupoAtual && grupoAtual.trim()) || 'Geral'
        const classificacao = inferirClassificacao(
          `${grupoNomeEfetivo} ${descricaoPadronizada}`,
          'DESPESAS',
        )

        // Preenche fornecedorNomePadronizado com a própria descrição normalizada caso não seja aba de fornecedor
        const fornNomePadronizado = normalizarNomeFornecedor(descricaoPadronizada)
        fornecedoresDetectadosSet.add(fornNomePadronizado)
        const fornObj = mapaFornecedoresPorNome.get(fornNomePadronizado)

        const grupoObj = mapaGruposPorNome.get(normalizarTexto(grupoNomeEfetivo))
        const descObj = mapaDescricoesPorNome.get(normalizarTexto(descricaoPadronizada))

        // Para cada coluna de competência >= jan/2026
        for (const colComp of colunasCompetencias) {
          const cellValor = row[colComp.colIdx]
          const valor = parseNumeroSeguro(cellValor)

          // Descartar células vazias, R$ 0,00 e erros de fórmula
          if (valor <= 0) continue

          const chaveDedup = gerarChaveDeduplicacao({
            lojaId: lojaObj.id,
            identificadorItem: descricaoPadronizada,
            data: colComp.dataIso,
            parcela: '1/1',
            valor,
          })

          const itemLanc: ItemLancamentoImportado = {
            tipoAba: 'DESPESAS',
            abaNome: sheetName,
            lojaCodigo: codigoLx,
            lojaId: lojaObj.id,
            lojaNome: lojaObj.nome,
            data: colComp.dataIso,
            competencia: colComp.competencia,
            ano: parseInt(colComp.competencia.split('-')[0], 10),
            mes: parseInt(colComp.competencia.split('-')[1], 10),
            classificacao,
            grupoNome: grupoNomeEfetivo,
            grupoId: grupoObj?.id,
            descricaoNome: descricaoPadronizada,
            descricaoId: descObj?.id,
            fornecedorNomeOriginal: descricaoPadronizada,
            fornecedorNomePadronizado: fornNomePadronizado,
            fornecedorId: fornObj?.id,
            valor,
            observacao: `Importado de ${sheetName} (competência ${colComp.competencia})`,
            dataVencimento: colComp.dataIso,
            // (2) TODAS AS DESPESAS E BOLETOS IMPORTADOS COMO PAGOS:
            // Gravar todo lançamento com status PAGO, usando a data constante da competência
            dataPagamento: colComp.dataIso,
            statusParcela: 'Paga',
            numeroParcela: 1,
            totalParcelas: 1,
            identificadorParcela: '1/1',
            chaveDedup,
          }

          if (chavesDoLote.has(chaveDedup)) {
            linhasDuplicadasAba++
            itemLanc.ehDuplicado = true
            itemLanc.motivoDuplicado = 'Duplicado dentro do próprio arquivo'
            lancamentosDuplicados.push(itemLanc)
          } else {
            chavesDoLote.add(chaveDedup)
            linhasValidasAba++
            totalValorAba += valor
            lancamentosValidos.push(itemLanc)
          }
        }
      }
    }

    // -------------------------------------------------------------
    // CASO B: ABA BOLETOS
    // Suporta AMBOS os layouts reais existentes no arquivo:
    // (B.1) Layout Matricial:
    //       Linha de cabeçalho contém 'FORNECEDOR' na Coluna A e colunas de datas / competências
    //       (ex: 2022-07-23, 2026-01-01, jan/26... coluna AR = total).
    // (B.2) Layout Linear:
    //       Coluna A = Fornecedor, Coluna C = Mês/Competência, Coluna D = Valor.
    // -------------------------------------------------------------
    else if (tipoAba === 'BOLETOS') {
      // 1. Detecta se a aba é MATRICIAL ou LINEAR
      let ehMatricial = false
      let headerRowIdxMatriz = -1
      let colFornMatriz = -1
      const colunasCompetenciasMatriz: { colIdx: number; competencia: string; dataIso: string }[] =
        []

      for (let r = 0; r < Math.min(rows.length, 15); r++) {
        const row = rows[r]
        if (!Array.isArray(row)) continue

        let cForn = -1
        const comps: { colIdx: number; competencia: string; dataIso: string }[] = []

        row.forEach((cell, idx) => {
          const norm = normalizarTexto(cell)
          if (!norm) return

          if (
            norm === 'fornecedor' ||
            norm.includes('fornecedores') ||
            norm.includes('favorecido') ||
            norm.includes('beneficiario')
          ) {
            cForn = idx
          } else {
            const comp = parseCompetenciaHeader(cell)
            if (comp) {
              const [anoStr] = comp.split('-')
              const ano = parseInt(anoStr, 10)
              if (ano >= 2026 && ano <= 2027) {
                const dataIso = `${comp}-01`
                comps.push({ colIdx: idx, competencia: comp, dataIso })
              }
            }
          }
        })

        // Se encontrou coluna Fornecedor e VÁRIAS colunas de competências (>= 2 colunas), é MATRIZ!
        if (cForn >= 0 && comps.length >= 2) {
          ehMatricial = true
          headerRowIdxMatriz = r
          colFornMatriz = cForn
          colunasCompetenciasMatriz.push(...comps)
          break
        }
      }

      if (ehMatricial) {
        // =========================================================
        // B.1: BOLETOS MATRICIAIS (Ex.: BOLETOS - L1)
        // Linha = Fornecedor | Colunas = Competências (jan/2026...)
        // =========================================================
        const ocorrenciasChaveBoletos = new Map<string, number>()

        for (let r = headerRowIdxMatriz + 1; r < rows.length; r++) {
          linhasLidasAba++
          const row = rows[r]
          if (!Array.isArray(row) || row.length === 0) continue

          const cellForn = colFornMatriz >= 0 ? row[colFornMatriz] : row[0]
          const rawForn = cellForn !== undefined && cellForn !== null ? String(cellForn).trim() : ''
          if (!rawForn) continue

          const normForn = normalizarTexto(rawForn)
          if (
            normForn.startsWith('total') ||
            normForn.startsWith('subtotal') ||
            normForn.includes('total geral') ||
            normForn.includes('somatorio') ||
            normForn === 'fornecedor' ||
            normForn === 'fornecedores' ||
            normForn === 'favorecido' ||
            normForn === 'boletos' ||
            (normForn.includes('royalties campanha') && normForn.includes('total'))
          ) {
            continue
          }

          // Se a linha for explicitamente uma linha de total/resumo (ex: 'TOTAL', 'SOMA', 'TOTAL GERAL')
          if (
            normForn === 'total' ||
            normForn.startsWith('total ') ||
            normForn.endsWith(' total')
          ) {
            continue
          }

          const nomeFornPadronizado = normalizarNomeFornecedor(rawForn)
          fornecedoresDetectadosSet.add(nomeFornPadronizado)
          const fornObj = mapaFornecedoresPorNome.get(nomeFornPadronizado)
          const descObj = mapaDescricoesPorNome.get(normalizarTexto(rawForn))
          const classificacao = inferirClassificacao(rawForn, 'BOLETOS')

          for (const colComp of colunasCompetenciasMatriz) {
            const cellValor = row[colComp.colIdx]
            const valor = parseNumeroSeguro(cellValor)
            if (valor <= 0) continue

            const [anoStr, mesStr] = colComp.competencia.split('-')
            const ano = parseInt(anoStr, 10)
            const mes = parseInt(mesStr, 10)

            // Sanidade de data
            if (ano < 2025 || ano > 2027) {
              linhasErrosAba++
              avisos.push(
                `Aba "${sheetName}" linha ${r + 1}: competência "${colComp.competencia}" fora da faixa 2025–2027.`,
              )
              continue
            }
            if (ano < 2026) continue

            // Na grade matricial de boletos, cada célula na interseção fornecedor × competência
            // representa UMA ÚNICA leitura.
            const chaveDedup = gerarChaveDeduplicacao({
              lojaId: lojaObj.id,
              identificadorItem: nomeFornPadronizado,
              data: colComp.dataIso,
              parcela: '1/1',
              valor,
            })

            const ehBoletoFuturo = colComp.competencia > mesCorrenteRef
            const statusParcela: StatusDespesaParcela = ehBoletoFuturo ? 'Pendente' : 'Paga'
            const dataPagamento = ehBoletoFuturo ? undefined : colComp.dataIso
            const observacao = ehBoletoFuturo
              ? `Boleto ${nomeFornPadronizado} (${sheetName} - a pagar vencimento ${colComp.dataIso})`
              : `Boleto ${nomeFornPadronizado} (${sheetName} - competência ${colComp.competencia})`

            const itemLanc: ItemLancamentoImportado = {
              tipoAba: 'BOLETOS',
              abaNome: sheetName,
              lojaCodigo: codigoLx,
              lojaId: lojaObj.id,
              lojaNome: lojaObj.nome,
              data: colComp.dataIso,
              competencia: colComp.competencia,
              ano,
              mes,
              classificacao,
              fornecedorNomeOriginal: rawForn,
              fornecedorNomePadronizado: nomeFornPadronizado,
              fornecedorId: fornObj?.id,
              descricaoNome: rawForn,
              descricaoId: descObj?.id,
              valor,
              observacao,
              dataVencimento: colComp.dataIso,
              dataPagamento,
              statusParcela,
              numeroParcela: 1,
              totalParcelas: 1,
              identificadorParcela: '1/1',
              chaveDedup,
            }

            if (chavesDoLote.has(chaveDedup)) {
              linhasDuplicadasAba++
              itemLanc.ehDuplicado = true
              itemLanc.motivoDuplicado = 'Duplicado dentro do próprio arquivo'
              lancamentosDuplicados.push(itemLanc)
            } else {
              chavesDoLote.add(chaveDedup)
              linhasValidasAba++
              totalValorAba += valor
              lancamentosValidos.push(itemLanc)
            }
          }
        }
      } else {
        // =========================================================
        // B.2: BOLETOS LINEARES (Ex.: L06 e L11)
        // Regra do usuário: FORNECEDOR na COLUNA A (0), competência/data na COLUNA C (2), VALOR na COLUNA D (3)
        // cada linha é um item; agrupar pelo fornecedor da coluna A.
        // Ler todas as linhas de dados sem descartar por formato de data.
        // =========================================================
        let headerRowIdx = -1
        let colForn = 0 // FORNECEDOR na COLUNA A
        let colComp = 2 // Competência/data na COLUNA C
        let colValor = 3 // VALOR na COLUNA D

        for (let r = 0; r < Math.min(rows.length, 10); r++) {
          const row = rows[r]
          if (!Array.isArray(row)) continue

          let foundForn = -1
          let foundComp = -1
          let foundVal = -1

          row.forEach((cell, idx) => {
            const norm = normalizarTexto(cell)
            if (!norm) return

            if (
              norm === 'fornecedor' ||
              norm.includes('fornecedores') ||
              norm.includes('favorecido') ||
              norm.includes('beneficiario')
            ) {
              foundForn = idx
            } else if (
              norm.includes('mes') ||
              norm.includes('competencia') ||
              norm.includes('data') ||
              norm.includes('vencimento') ||
              norm.includes('lancamento') ||
              norm.includes('periodo')
            ) {
              foundComp = idx
            } else if (
              norm.includes('valor') ||
              norm === 'total' ||
              norm.includes('vlr') ||
              norm.includes('pago')
            ) {
              foundVal = idx
            }
          })

          if (foundForn >= 0 || (foundComp >= 0 && foundVal >= 0)) {
            headerRowIdx = r
            if (foundForn >= 0) colForn = foundForn
            if (foundComp >= 0) colComp = foundComp
            if (foundVal >= 0) colValor = foundVal
            break
          }
        }

        const startRow = headerRowIdx >= 0 ? headerRowIdx + 1 : 1
        const ocorrenciasChaveBoletos = new Map<string, number>()

        for (let r = startRow; r < rows.length; r++) {
          linhasLidasAba++
          const row = rows[r]
          if (!Array.isArray(row) || row.length === 0) continue

          const cellForn =
            row[colForn] !== undefined && row[colForn] !== null ? row[colForn] : row[0]
          const rawForn = cellForn !== undefined && cellForn !== null ? String(cellForn).trim() : ''
          if (!rawForn) continue

          const normForn = normalizarTexto(rawForn)
          if (
            normForn.startsWith('total') ||
            normForn.startsWith('subtotal') ||
            normForn.includes('total geral') ||
            normForn === 'fornecedor' ||
            normForn === 'fornecedores' ||
            normForn === 'favorecido' ||
            normForn === 'boletos'
          ) {
            continue
          }

          let cellValor = row[colValor]
          let valor = parseNumeroSeguro(cellValor)

          if (valor <= 0) {
            // Procura na linha a primeira coluna com número > 0 (exceto fornecedor e competência)
            for (let c = 0; c < row.length; c++) {
              if (c === colForn || c === colComp) continue
              const vTentativa = parseNumeroSeguro(row[c])
              if (vTentativa > 0) {
                valor = vTentativa
                break
              }
            }
          }

          if (valor <= 0) continue

          const cellComp = row[colComp]
          let competenciaEfetiva = parseCompetenciaHeader(cellComp)

          if (!competenciaEfetiva) {
            const dataPlan = parseDataPlanilha(cellComp)
            if (dataPlan && /^\d{4}-\d{2}-\d{2}$/.test(dataPlan)) {
              competenciaEfetiva = dataPlan.slice(0, 7)
            }
          }

          // Se na coluna C veio número de série de data do Excel (ex: 46023 para jan/2026)
          if (!competenciaEfetiva && typeof cellComp === 'number') {
            try {
              const d = XLSX.SSF.parse_date_code(cellComp)
              if (d && d.y && d.m) {
                competenciaEfetiva = `${d.y}-${String(d.m).padStart(2, '0')}`
              }
            } catch {
              /* ignore */
            }
          }

          // Se ainda não achou competência na coluna C, varre outras células da linha
          if (!competenciaEfetiva) {
            for (let c = 0; c < row.length; c++) {
              if (c === colForn || c === colValor) continue
              const cTentativa = parseCompetenciaHeader(row[c])
              if (cTentativa) {
                competenciaEfetiva = cTentativa
                break
              }
              const dtTentativa = parseDataPlanilha(row[c])
              if (dtTentativa && /^\d{4}-\d{2}-\d{2}$/.test(dtTentativa)) {
                competenciaEfetiva = dtTentativa.slice(0, 7)
                break
              }
              if (typeof row[c] === 'number' && row[c] > 40000 && row[c] < 60000) {
                try {
                  const d = XLSX.SSF.parse_date_code(row[c])
                  if (d && d.y >= 2026 && d.m) {
                    competenciaEfetiva = `${d.y}-${String(d.m).padStart(2, '0')}`
                    break
                  }
                } catch {
                  /* ignore */
                }
              }
            }
          }

          // Fallback seguro: se a linha tem valor e fornecedor válido mas a competência não foi detectada,
          // assume a competência padrão do arquivo (2026-01) para não perder boletos da L06/L11
          if (!competenciaEfetiva) {
            competenciaEfetiva = '2026-01'
          }

          const [anoStr, mesStr] = competenciaEfetiva.split('-')
          const ano = parseInt(anoStr, 10)
          const mes = parseInt(mesStr, 10)

          if (ano < 2026) continue

          const dataCompleta = parseDataPlanilha(cellComp)
          const dataEfetiva =
            dataCompleta && dataCompleta.startsWith(competenciaEfetiva)
              ? dataCompleta
              : `${competenciaEfetiva}-01`

          const nomeFornPadronizado = normalizarNomeFornecedor(rawForn)
          fornecedoresDetectadosSet.add(nomeFornPadronizado)

          const fornObj = mapaFornecedoresPorNome.get(nomeFornPadronizado)
          const descObj = mapaDescricoesPorNome.get(normalizarTexto(rawForn))
          const classificacao = inferirClassificacao(rawForn, 'BOLETOS')

          // Regra (B): cada linha é um item; agrupar pelo fornecedor da coluna A.
          // Identificador da linha preserva cada item individualmente para nunca descartar itens reais.
          const chaveDedup = `${lojaObj.id}_BOLETO_LIN_${r}_${nomeFornPadronizado}_${dataEfetiva}_${Math.round(valor * 100)}`

          const ehBoletoFuturo = competenciaEfetiva > mesCorrenteRef
          const statusParcela: StatusDespesaParcela = ehBoletoFuturo ? 'Pendente' : 'Paga'
          const dataPagamento = ehBoletoFuturo ? undefined : dataEfetiva
          const observacao = ehBoletoFuturo
            ? `Boleto ${nomeFornPadronizado} (${sheetName} - a pagar vencimento ${dataEfetiva})`
            : `Boleto ${nomeFornPadronizado} (${sheetName} - competência ${competenciaEfetiva})`

          const itemLanc: ItemLancamentoImportado = {
            tipoAba: 'BOLETOS',
            abaNome: sheetName,
            lojaCodigo: codigoLx,
            lojaId: lojaObj.id,
            lojaNome: lojaObj.nome,
            data: dataEfetiva,
            competencia: competenciaEfetiva,
            ano,
            mes,
            classificacao,
            fornecedorNomeOriginal: rawForn,
            fornecedorNomePadronizado: nomeFornPadronizado,
            fornecedorId: fornObj?.id,
            descricaoNome: rawForn,
            descricaoId: descObj?.id,
            valor,
            observacao,
            dataVencimento: dataEfetiva,
            dataPagamento,
            statusParcela,
            numeroParcela: 1,
            totalParcelas: 1,
            identificadorParcela: '1/1',
            chaveDedup,
          }

          if (chavesDoLote.has(chaveDedup)) {
            linhasDuplicadasAba++
            itemLanc.ehDuplicado = true
            itemLanc.motivoDuplicado = 'Duplicado dentro do próprio arquivo'
            lancamentosDuplicados.push(itemLanc)
          } else {
            chavesDoLote.add(chaveDedup)
            linhasValidasAba++
            totalValorAba += valor
            lancamentosValidos.push(itemLanc)
          }
        }
      }
    }

    resumosAbas.push({
      nome: sheetName,
      tipo: tipoAba,
      lojaCodigo: codigoLx,
      lojaEncontrada: true,
      linhasLidas: linhasLidasAba,
      linhasValidas: linhasValidasAba,
      linhasDuplicadas: linhasDuplicadasAba,
      linhasErros: linhasErrosAba,
      totalValor: Math.round(totalValorAba * 100) / 100,
      status: 'importada',
    })
  }

  const totalValido = lancamentosValidos.length
  const totalDuplicado = lancamentosDuplicados.length
  const totalLido = totalValido + totalDuplicado
  const totalValorValido =
    Math.round(lancamentosValidos.reduce((acc, it) => acc + it.valor, 0) * 100) / 100

  return {
    sucesso: erros.length === 0,
    resumosAbas,
    lancamentosValidos,
    lancamentosDuplicados,
    erros,
    avisos,
    totalLido,
    totalValido,
    totalDuplicado,
    totalValorValido,
    fornecedoresDetectados: Array.from(fornecedoresDetectadosSet).sort(),
  }
}

// ==========================================
// GRAVAÇÃO IDEMPOTENTE NO POCKETBASE COM LOTES E RETRY CONTRA 429
// ==========================================

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Executa uma requisição assíncrona ao PocketBase com retentativas automáticas e backoff exponencial
 * para absorver erros HTTP 429 (Too Many Requests / Rate Limit) sem falhar ou abortar a importação.
 */
export async function executarComRetryPB<T>(
  fn: () => Promise<T>,
  tentativasMax = 6,
  delayInicialMs = 800,
  contexto = 'Operação',
): Promise<T> {
  let tentativa = 0
  let delay = delayInicialMs

  while (tentativa < tentativasMax) {
    try {
      return await fn()
    } catch (err: any) {
      tentativa++
      const status =
        err?.status ||
        err?.response?.status ||
        err?.statusCode ||
        err?.data?.code ||
        err?.status_code

      const errMsg = String(err?.message || '').toLowerCase()
      const isRateLimit =
        status === 429 ||
        errMsg.includes('429') ||
        errMsg.includes('too many requests') ||
        errMsg.includes('rate limit')

      if (isRateLimit && tentativa < tentativasMax) {
        let tempoEspera = delay
        // Verifica se há header Retry-After na resposta
        const retryAfterHeader =
          err?.response?.headers?.get?.('retry-after') ||
          err?.headers?.['retry-after'] ||
          err?.response?.headers?.['retry-after'] ||
          err?.data?.retry_after

        if (retryAfterHeader) {
          const parsedSec = parseInt(String(retryAfterHeader), 10)
          if (!isNaN(parsedSec) && parsedSec > 0) {
            tempoEspera = parsedSec * 1000
          }
        } else {
          // Backoff crescente com jitter aleatório (800ms -> 1600ms -> 3200ms...)
          const jitter = Math.floor(Math.random() * 250)
          tempoEspera = delay + jitter
          delay = Math.min(delay * 2, 8000)
        }

        console.warn(
          `[Despesas Import] 429 Too Many Requests em ${contexto}. Tentativa ${tentativa}/${tentativasMax}. Aguardando ${tempoEspera}ms para retentar...`,
        )
        await sleep(tempoEspera)
      } else {
        throw err
      }
    }
  }

  throw new Error(`Excedido o limite de ${tentativasMax} tentativas ao executar ${contexto}`)
}

export async function salvarLoteDespesasEBoletos(params: {
  resultadoParse: ResultadoParseDespesasEBoletos
  usuarioId?: string
  usuarioNome?: string
  onProgresso?: (etapa: string, percentual: number) => void
}): Promise<ResultadoGravacaoDespesasEBoletos> {
  const { resultadoParse, usuarioId, usuarioNome, onProgresso } = params
  const res: ResultadoGravacaoDespesasEBoletos = {
    sucesso: true,
    lancamentosCriados: 0,
    lancamentosAtualizados: 0,
    parcelasCriadas: 0,
    parcelasAtualizadas: 0,
    fornecedoresCriados: 0,
    duplicadosIgnorados: 0,
    errosPorLinha: [],
  }

  if (resultadoParse.lancamentosValidos.length === 0) {
    return res
  }

  // 1. Carregar dados existentes para checagem rápida em memória com retry
  if (onProgresso) onProgresso('Carregando fornecedores e lançamentos existentes...', 5)

  const [fornecedoresExistentes, lancamentosExistentes, parcelasExistentes, lojasLista] =
    await Promise.all([
      executarComRetryPB(
        () =>
          pb
            .collection('despesas_fornecedores')
            .getFullList<DespesaFornecedor>({ sort: 'nome_padronizado' }),
        5,
        600,
        'leitura de fornecedores',
      ).catch(() => [] as DespesaFornecedor[]),
      executarComRetryPB(
        () =>
          pb.collection('despesas_lancamentos').getFullList<DespesaLancamento>({
            filter: "ano >= 2026 || created >= '2026-01-01'",
          }),
        5,
        600,
        'leitura de lançamentos existentes',
      ).catch(() => [] as DespesaLancamento[]),
      executarComRetryPB(
        () =>
          pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
            filter: "data_vencimento >= '2026-01-01' || created >= '2026-01-01'",
          }),
        5,
        600,
        'leitura de parcelas existentes',
      ).catch(() => [] as DespesaParcela[]),
      executarComRetryPB(
        () => pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
        5,
        600,
        'leitura de lojas',
      ).catch(() => [] as Loja[]),
    ])

  const mapaLojasPorId = new Map<string, Loja>()
  for (const lj of lojasLista) {
    mapaLojasPorId.set(lj.id, lj)
  }

  const detalhesPorLoja: Record<string, DetalheLojaGravacao> = {}

  for (const lj of lojasLista) {
    const cod = lj.codigo || lj.id
    detalhesPorLoja[cod] = {
      corrigidos: 0,
      removidos: 0,
      criados: 0,
      pendentesCorrigidos: 0,
      erros: 0,
    }
  }

  // Mapas de fornecedores
  const mapaFornecedorPorNome = new Map<string, DespesaFornecedor>()
  for (const f of fornecedoresExistentes) {
    mapaFornecedorPorNome.set(normalizarNomeFornecedor(f.nome_padronizado), f)
  }

  // 2. Criação automática de novos fornecedores que ainda não existem (com retry e pausa curta)
  if (onProgresso) onProgresso('Criando novos fornecedores identificados...', 10)

  let fornCount = 0
  for (const nomeForn of resultadoParse.fornecedoresDetectados) {
    const key = normalizarNomeFornecedor(nomeForn)
    if (!key || mapaFornecedorPorNome.has(key)) continue

    try {
      const novo = await executarComRetryPB(
        () =>
          pb.collection('despesas_fornecedores').create<DespesaFornecedor>({
            nome_padronizado: nomeForn,
            ativo: true,
            observacoes: 'Cadastrado automaticamente via importação de Despesas/Boletos',
          }),
        6,
        800,
        `criação de fornecedor "${nomeForn}"`,
      )
      mapaFornecedorPorNome.set(key, novo)
      res.fornecedoresCriados++
      fornCount++
      if (fornCount % 5 === 0) {
        await sleep(120)
      }
    } catch (err: any) {
      console.warn(`Erro ao criar fornecedor ${nomeForn}:`, err)
      res.errosPorLinha.push(`Fornecedor "${nomeForn}": ${err?.message || err}`)
    }
  }

  // 3. Organiza os registros importados do arquivo por loja para reconciliação célula a célula (Item D)
  // Identifica quais lojas foram lidas nesta importação
  const lojasLidasIds = new Set<string>()
  for (const it of resultadoParse.lancamentosValidos) {
    lojasLidasIds.add(it.lojaId)
  }

  // Agrupamento dos lançamentos válidos da planilha por loja
  const itensArquivoPorLoja = new Map<string, ItemLancamentoImportado[]>()
  for (const it of resultadoParse.lancamentosValidos) {
    const list = itensArquivoPorLoja.get(it.lojaId) || []
    list.push(it)
    itensArquivoPorLoja.set(it.lojaId, list)
  }

  // Conjuntos para rastrear o que foi correspondido/usado
  const parcelasUsadasIds = new Set<string>()
  const lancamentosUsadosIds = new Set<string>()

  let totalOrfãosRemovidos = 0
  let totalDuplicadosRemovidos = 0
  let totalPendentesCorrigidos = 0

  if (onProgresso) onProgresso('Reconciliando e gravando lançamentos por loja...', 20)

  // 4. Executa a gravação e reconciliação loja por loja
  for (const [lojaId, itensLoja] of itensArquivoPorLoja.entries()) {
    const lojaObj = mapaLojasPorId.get(lojaId)
    const lojaCod = lojaObj?.codigo || 'L'

    if (!detalhesPorLoja[lojaCod]) {
      detalhesPorLoja[lojaCod] = {
        corrigidos: 0,
        removidos: 0,
        criados: 0,
        pendentesCorrigidos: 0,
        erros: 0,
      }
    }

    // (C) RECONCILIAÇÃO ZERAR E REGRAVAR:
    // para cada aba DESPESAS-Lx e BOLETOS-Lx, identificar todos os lançamentos importados
    // daquela loja daquele tipo (observação "Importado de ...") ou vinculados à importação.
    // Para garantir fidelidade absoluta e idempotência, qualquer resíduo anterior importado daquela loja
    // é zerado antes de reinserir do zero exatamente as linhas de item da aba.
    const parcelasDaLoja = parcelasExistentes.filter((p) => {
      if (p.loja_id !== lojaId) return false
      const obs = (p.observacao || '').toLowerCase()
      const desc = (p.descricao || '').toLowerCase()
      const dataRef = p.data_vencimento || p.data_pagamento || p.created || ''
      const ehDataAlvo = dataRef.startsWith('2026') || dataRef.startsWith('2027')
      return (
        obs.includes('importado de') ||
        obs.includes('boleto') ||
        obs.includes('despesas') ||
        (ehDataAlvo && (obs.includes('importado') || p.tipo === 'fornecedor'))
      )
    })

    // Pool de parcelas disponíveis para casamento
    const poolParcelas = [...parcelasDaLoja]

    // Divide os itens da loja em sub-lotes controlados (ex.: 5 itens por lote) com intervalo de respiro
    const TAMANHO_SUB_LOTE = 5
    const INTERVALO_SUB_LOTE_MS = 150

    for (let i = 0; i < itensLoja.length; i += TAMANHO_SUB_LOTE) {
      const loteItens = itensLoja.slice(i, i + TAMANHO_SUB_LOTE)

      for (const item of loteItens) {
        const dataVenc = item.dataVencimento || item.data
        const dataPagto = item.dataPagamento || dataVenc
        const valorCentavos = Math.round(item.valor * 100)

        const nomeFornCorreto = item.fornecedorNomePadronizado || item.fornecedorNomeOriginal || ''
        let fornIdCorreto = item.fornecedorId
        if (nomeFornCorreto && !fornIdCorreto) {
          const fObj = mapaFornecedorPorNome.get(normalizarNomeFornecedor(nomeFornCorreto))
          if (fObj) fornIdCorreto = fObj.id
        }

        const tipoFinal: TipoDespesaLancamento =
          item.tipoAba === 'BOLETOS' ? 'fornecedor' : 'despesa'
        const descParcela =
          item.descricaoNome ||
          nomeFornCorreto ||
          (item.tipoAba === 'BOLETOS' ? 'Conta de fornecedor' : 'Despesa')

        // Casamento com parcela existente:
        // Exige mesmo tipo ('fornecedor' para BOLETOS, 'despesa' para DESPESAS)
        // + mesma competência + mesmo valor centavo a centavo + mesmo fornecedor/descrição
        let matchIdx = poolParcelas.findIndex((p) => {
          if (parcelasUsadasIds.has(p.id)) return false
          if (p.tipo && p.tipo !== tipoFinal) return false

          const pCentavos = Math.round((p.valor || 0) * 100)
          if (pCentavos !== valorCentavos) return false

          const pData = (p.data_pagamento || p.data_vencimento || '').slice(0, 7)
          if (pData !== item.competencia) return false

          // Casamento textual normalizado da descrição ou fornecedor
          const pTexto = normalizarTexto(`${p.descricao || ''} ${p.fornecedor_nome || ''}`)
          const itemTexto = normalizarTexto(`${item.descricaoNome || ''} ${nomeFornCorreto || ''}`)

          if (pTexto && itemTexto) {
            if (pTexto === itemTexto || pTexto.includes(itemTexto) || itemTexto.includes(pTexto)) {
              return true
            }
          }
          return false
        })

        // Fallback: se não achou por texto, casa estritamente por mesmo tipo + competência + valor
        if (matchIdx < 0) {
          matchIdx = poolParcelas.findIndex((p) => {
            if (parcelasUsadasIds.has(p.id)) return false
            if (p.tipo && p.tipo !== tipoFinal) return false
            const pCentavos = Math.round((p.valor || 0) * 100)
            if (pCentavos !== valorCentavos) return false
            const pData = (p.data_pagamento || p.data_vencimento || '').slice(0, 7)
            return pData === item.competencia
          })
        }

        const ehItemFuturo = item.statusParcela === 'Pendente' || !item.dataPagamento
        const statusAlvo: StatusDespesaParcela = ehItemFuturo ? 'Pendente' : 'Paga'
        const dataPagamentoAlvo = ehItemFuturo ? null : dataPagto
        const pagoPorIdAlvo = ehItemFuturo ? null : usuarioId || null
        const pagoPorNomeAlvo = ehItemFuturo ? null : usuarioNome || 'Importador'

        if (matchIdx >= 0) {
          // Encontrou parcela existente! Reconcilia in-place de acordo com o status lido (Pendente ou Paga)
          const parcelaExistente = poolParcelas[matchIdx]
          parcelasUsadasIds.add(parcelaExistente.id)
          if (parcelaExistente.lancamento_id) {
            lancamentosUsadosIds.add(parcelaExistente.lancamento_id)
          }

          try {
            const patchParcela: any = {
              status: statusAlvo,
              data_pagamento: dataPagamentoAlvo,
              data_vencimento: dataVenc,
              tipo: tipoFinal,
              classificacao: item.classificacao,
              pago_por_id: pagoPorIdAlvo,
              pago_por_nome: pagoPorNomeAlvo,
            }

            if (
              item.observacao &&
              (!parcelaExistente.observacao || parcelaExistente.observacao !== item.observacao)
            ) {
              patchParcela.observacao = item.observacao
            }

            // Garante que descrição e fornecedor NUNCA fiquem vazios
            if (
              descParcela &&
              (!parcelaExistente.descricao || parcelaExistente.descricao !== descParcela)
            ) {
              patchParcela.descricao = descParcela
            }
            if (
              nomeFornCorreto &&
              (!parcelaExistente.fornecedor_nome ||
                parcelaExistente.fornecedor_nome !== nomeFornCorreto)
            ) {
              patchParcela.fornecedor_nome = nomeFornCorreto
              if (fornIdCorreto) patchParcela.fornecedor_id = fornIdCorreto
            }

            let precisaAtualizar =
              parcelaExistente.status !== statusAlvo ||
              (parcelaExistente.data_pagamento || null) !== dataPagamentoAlvo ||
              parcelaExistente.data_vencimento !== dataVenc ||
              parcelaExistente.tipo !== tipoFinal ||
              Boolean(patchParcela.descricao) ||
              Boolean(patchParcela.fornecedor_nome)

            if (statusAlvo === 'Paga' && parcelaExistente.status === 'Pendente') {
              totalPendentesCorrigidos++
              detalhesPorLoja[lojaCod].pendentesCorrigidos++
            }

            if (precisaAtualizar) {
              await executarComRetryPB(
                () => pb.collection('despesas_parcelas').update(parcelaExistente.id, patchParcela),
                6,
                800,
                `atualização de parcela ${parcelaExistente.id} (${lojaCod})`,
              )
              res.parcelasAtualizadas++
              detalhesPorLoja[lojaCod].corrigidos++
            } else {
              res.duplicadosIgnorados++
            }

            // Se houver lançamento pai correspondente, atualiza garantindo preenchimento de descrição e fornecedor
            if (parcelaExistente.lancamento_id) {
              const lancExistente = lancamentosExistentes.find(
                (l) => l.id === parcelaExistente.lancamento_id,
              )
              if (lancExistente) {
                const patchLanc: any = {
                  atualizado_por_id: usuarioId || null,
                  atualizado_por_nome: usuarioNome || 'Importador',
                  data: item.data,
                  competencia: item.competencia,
                  ano: item.ano,
                  mes: item.mes,
                  tipo: tipoFinal,
                  classificacao: item.classificacao,
                }
                if (item.descricaoId && lancExistente.descricao_id !== item.descricaoId) {
                  patchLanc.descricao_id = item.descricaoId
                }
                if (item.grupoId && lancExistente.grupo_id !== item.grupoId) {
                  patchLanc.grupo_id = item.grupoId
                }
                if (nomeFornCorreto && lancExistente.fornecedor_nome !== nomeFornCorreto) {
                  patchLanc.fornecedor_nome = nomeFornCorreto
                }
                if (fornIdCorreto && lancExistente.fornecedor_id !== fornIdCorreto) {
                  patchLanc.fornecedor_id = fornIdCorreto
                }
                await executarComRetryPB(
                  () => pb.collection('despesas_lancamentos').update(lancExistente.id, patchLanc),
                  6,
                  800,
                  `atualização de lançamento ${lancExistente.id} (${lojaCod})`,
                )
                res.lancamentosAtualizados++
              }
            }
          } catch (err: any) {
            console.error(`Erro ao atualizar parcela existente ${parcelaExistente.id}:`, err)
            detalhesPorLoja[lojaCod].erros++
            res.errosPorLinha.push(
              `Aba ${item.abaNome} (${item.lojaCodigo} - R$ ${item.valor.toFixed(2)}): ${err?.message || err}`,
            )
          }
        } else {
          // Não encontrou parcela correspondente: cria novo lançamento e parcela PAGO com retry e backoff
          try {
            const payloadLanc: any = {
              loja_id: item.lojaId,
              competencia: item.competencia,
              ano: item.ano,
              mes: item.mes,
              data: item.data,
              tipo: tipoFinal,
              classificacao: item.classificacao,
              valor: item.valor,
              observacao: item.observacao || '',
              qtd_parcelas: item.totalParcelas || 1,
              periodicidade: 'mensal',
              intervalo_dias: 30,
              criado_por_id: usuarioId || null,
              criado_por_nome: usuarioNome || 'Importador',
              atualizado_por_id: usuarioId || null,
              atualizado_por_nome: usuarioNome || 'Importador',
            }

            if (item.grupoId) payloadLanc.grupo_id = item.grupoId
            if (item.descricaoId) payloadLanc.descricao_id = item.descricaoId
            if (fornIdCorreto) payloadLanc.fornecedor_id = fornIdCorreto
            // Parser nunca grava lançamento sem descrição/fornecedor preenchidos a partir da linha do arquivo
            payloadLanc.fornecedor_nome = nomeFornCorreto || descParcela || 'Despesas Gerais'

            const lancCriado = await executarComRetryPB(
              () => pb.collection('despesas_lancamentos').create<DespesaLancamento>(payloadLanc),
              6,
              800,
              `criação de lançamento (${lojaCod} - ${item.valor})`,
            )
            res.lancamentosCriados++
            detalhesPorLoja[lojaCod].criados++
            lancamentosUsadosIds.add(lancCriado.id)

            const payloadParc: any = {
              lancamento_id: lancCriado.id,
              loja_id: item.lojaId,
              tipo: tipoFinal,
              classificacao: item.classificacao,
              fornecedor_id: fornIdCorreto || null,
              fornecedor_nome: nomeFornCorreto || '',
              descricao: descParcela,
              numero_parcela: item.numeroParcela || 1,
              total_parcelas: item.totalParcelas || 1,
              identificador_parcela: item.identificadorParcela || '1/1',
              valor: item.valor,
              data_vencimento: dataVenc,
              status: statusAlvo,
              data_pagamento: dataPagamentoAlvo,
              pago_por_id: pagoPorIdAlvo,
              pago_por_nome: pagoPorNomeAlvo,
              observacao: item.observacao || '',
            }

            const parcCriada = await executarComRetryPB(
              () => pb.collection('despesas_parcelas').create<DespesaParcela>(payloadParc),
              6,
              800,
              `criação de parcela (${lojaCod} - ${item.valor})`,
            )
            res.parcelasCriadas++
            parcelasUsadasIds.add(parcCriada.id)
          } catch (err: any) {
            console.error(
              `Erro ao gravar novo lançamento (${item.lojaCodigo} - ${item.valor}):`,
              err,
            )
            detalhesPorLoja[lojaCod].erros++
            res.errosPorLinha.push(
              `Aba ${item.abaNome} (${item.lojaCodigo} - R$ ${item.valor.toFixed(2)}): ${err?.message || err}`,
            )
          }
        }
      }

      // Intervalo entre sub-lotes para evitar rajada e proteger rate limit
      if (i + TAMANHO_SUB_LOTE < itensLoja.length) {
        await sleep(INTERVALO_SUB_LOTE_MS)
      }
    }

    // 5. APAGAR DUPLICADOS / ÓRFÃOS CRIADOS ANTERIORMENTE NESTA LOJA (Problema A item 3):
    // Qualquer parcela anterior de despesa/boleto desta loja que NÃO correspondeu
    // a nenhuma linha do arquivo atual deve ser removida como órfão ou duplicata de rodadas anteriores,
    // mantendo exatamente 1 lançamento por linha do arquivo.
    const parcelasOrfasDestaLoja = poolParcelas.filter((p) => !parcelasUsadasIds.has(p.id))
    for (const pOrfa of parcelasOrfasDestaLoja) {
      try {
        await executarComRetryPB(
          () => pb.collection('despesas_parcelas').delete(pOrfa.id),
          5,
          600,
          `remoção de parcela órfã/duplicada ${pOrfa.id}`,
        )
        totalOrfãosRemovidos++
        totalDuplicadosRemovidos++
        detalhesPorLoja[lojaCod].removidos++

        if (pOrfa.lancamento_id && !lancamentosUsadosIds.has(pOrfa.lancamento_id)) {
          // Verifica se não há outras parcelas restantes para esse lançamento
          const outrasParcelas = parcelasExistentes.filter(
            (o) =>
              o.lancamento_id === pOrfa.lancamento_id &&
              o.id !== pOrfa.id &&
              !parcelasUsadasIds.has(o.id),
          )
          if (outrasParcelas.length === 0) {
            await executarComRetryPB(
              () => pb.collection('despesas_lancamentos').delete(pOrfa.lancamento_id!),
              5,
              600,
              `remoção de lançamento órfão ${pOrfa.lancamento_id}`,
            ).catch(() => null)
          }
        }
      } catch (errRem: any) {
        console.warn(`Erro ao remover parcela órfã ${pOrfa.id}:`, errRem)
      }
    }

    // 5.1 Também remove lançamentos da loja que ficaram órfãos (sem nenhuma parcela usada)
    const lancamentosOrfaosLoja = lancamentosExistentes.filter(
      (l) => l.loja_id === lojaId && !lancamentosUsadosIds.has(l.id),
    )
    for (const lOrfao of lancamentosOrfaosLoja) {
      const temParcelaAtiva = parcelasExistentes.some(
        (p) => p.lancamento_id === lOrfao.id && parcelasUsadasIds.has(p.id),
      )
      if (!temParcelaAtiva) {
        try {
          await executarComRetryPB(
            () => pb.collection('despesas_lancamentos').delete(lOrfao.id),
            5,
            600,
            `remoção de lançamento órfão sem parcelas ${lOrfao.id}`,
          ).catch(() => null)
        } catch {
          /* intentionally ignored */
        }
      }
    }
  }

  // 6. Varredura global e limpeza de resíduos das abas SALARIOS e CAROLLUCAS gravados em importações anteriores:
  // Se algo dessas duas abas já foi gravado no banco (mesmo em lojas não lidas ou sem loja_id), remover como órfão.
  let totalOrfaosApoioRemovidos = 0
  try {
    for (const p of parcelasExistentes) {
      if (parcelasUsadasIds.has(p.id)) continue
      const obs = (p.observacao || '').toLowerCase()
      const desc = (p.descricao || '').toLowerCase()
      const forn = (p.fornecedor_nome || '').toLowerCase()

      const ehApoio =
        obs.includes('salarios') ||
        obs.includes('salario') ||
        obs.includes('carollucas') ||
        obs.includes('carolucas') ||
        (obs.includes('carol') && obs.includes('lucas')) ||
        desc.includes('carollucas') ||
        desc.includes('carolucas') ||
        (desc.includes('carol') && desc.includes('lucas')) ||
        forn.includes('carollucas') ||
        forn.includes('carolucas') ||
        (forn.includes('carol') && forn.includes('lucas'))

      if (ehApoio) {
        try {
          await executarComRetryPB(
            () => pb.collection('despesas_parcelas').delete(p.id),
            5,
            600,
            `remoção de parcela residual de apoio ${p.id}`,
          )
          parcelasUsadasIds.add(p.id)
          totalOrfãosRemovidos++
          totalOrfaosApoioRemovidos++

          const lojaObj = p.loja_id ? mapaLojasPorId.get(p.loja_id) : null
          const lojaCod = lojaObj?.codigo || 'L_OUTRAS'
          if (!detalhesPorLoja[lojaCod]) {
            detalhesPorLoja[lojaCod] = {
              corrigidos: 0,
              removidos: 0,
              criados: 0,
              pendentesCorrigidos: 0,
              erros: 0,
              orfaosApoioRemovidos: 0,
            }
          }
          detalhesPorLoja[lojaCod].removidos++
          detalhesPorLoja[lojaCod].orfaosApoioRemovidos =
            (detalhesPorLoja[lojaCod].orfaosApoioRemovidos || 0) + 1

          if (p.lancamento_id && !lancamentosUsadosIds.has(p.lancamento_id)) {
            const outrasParcelas = parcelasExistentes.filter(
              (o) => o.lancamento_id === p.lancamento_id && o.id !== p.id,
            )
            if (outrasParcelas.length === 0) {
              await executarComRetryPB(
                () => pb.collection('despesas_lancamentos').delete(p.lancamento_id!),
                5,
                600,
                `remoção de lançamento órfão de apoio ${p.lancamento_id}`,
              ).catch(() => null)
            }
          }
        } catch (errDelApoio) {
          console.warn(`Erro ao remover parcela órfã de apoio ${p.id}:`, errDelApoio)
        }
      }
    }

    // Limpeza de lançamentos residuais diretos de SALARIOS / CAROLLUCAS sem parcelas
    for (const lanc of lancamentosExistentes) {
      if (lancamentosUsadosIds.has(lanc.id)) continue
      const obs = (lanc.observacao || '').toLowerCase()
      const forn = (lanc.fornecedor_nome || '').toLowerCase()
      const ehApoioLanc =
        obs.includes('salarios') ||
        obs.includes('salario') ||
        obs.includes('carollucas') ||
        obs.includes('carolucas') ||
        (obs.includes('carol') && obs.includes('lucas')) ||
        forn.includes('carollucas') ||
        forn.includes('carolucas') ||
        (forn.includes('carol') && forn.includes('lucas'))

      if (ehApoioLanc) {
        try {
          await executarComRetryPB(
            () => pb.collection('despesas_lancamentos').delete(lanc.id),
            5,
            600,
            `remoção de lançamento de apoio ${lanc.id}`,
          )
          lancamentosUsadosIds.add(lanc.id)
          totalOrfãosRemovidos++
          totalOrfaosApoioRemovidos++

          const lojaObj = lanc.loja_id ? mapaLojasPorId.get(lanc.loja_id) : null
          const lojaCod = lojaObj?.codigo || 'L_OUTRAS'
          if (!detalhesPorLoja[lojaCod]) {
            detalhesPorLoja[lojaCod] = {
              corrigidos: 0,
              removidos: 0,
              criados: 0,
              pendentesCorrigidos: 0,
              erros: 0,
              orfaosApoioRemovidos: 0,
            }
          }
          detalhesPorLoja[lojaCod].removidos++
          detalhesPorLoja[lojaCod].orfaosApoioRemovidos =
            (detalhesPorLoja[lojaCod].orfaosApoioRemovidos || 0) + 1
        } catch (errDelLancApoio) {
          console.warn(`Erro ao remover lançamento órfão de apoio ${lanc.id}:`, errDelLancApoio)
        }
      }
    }

    // Limpeza de fornecedores criados indevidamente com nomes de apoio (ex: "CAROLLUCAS", "CAROL LUCAS", "SALARIOS")
    let fornApoioRemovidos = 0
    for (const forn of fornecedoresExistentes) {
      const nomeNorm = normalizarTexto(forn.nome_padronizado)
      const semEspacos = nomeNorm.replace(/[^a-z0-9]/g, '')
      const ehFornApoio =
        semEspacos === 'carollucas' ||
        semEspacos === 'carolucas' ||
        semEspacos === 'salarios' ||
        semEspacos === 'salario' ||
        nomeNorm === 'carol lucas' ||
        nomeNorm === 'salarios'

      if (ehFornApoio) {
        // Verifica se algum lançamento válido ainda usa esse fornecedor
        const emUso =
          resultadoParse.lancamentosValidos.some(
            (v) =>
              v.fornecedorId === forn.id ||
              normalizarTexto(v.fornecedorNomePadronizado) === nomeNorm,
          ) ||
          parcelasExistentes.some(
            (p) => p.fornecedor_id === forn.id && !parcelasUsadasIds.has(p.id),
          )

        if (!emUso) {
          try {
            await executarComRetryPB(
              () => pb.collection('despesas_fornecedores').delete(forn.id),
              5,
              600,
              `remoção de fornecedor indevido de apoio ${forn.id} (${forn.nome_padronizado})`,
            )
            fornApoioRemovidos++
          } catch (errDelForn) {
            console.warn(`Erro ao remover fornecedor de apoio ${forn.id}:`, errDelForn)
          }
        }
      }
    }
    if (fornApoioRemovidos > 0) {
      res.fornecedoresApoioRemovidos = fornApoioRemovidos
    }
  } catch (errVarreduraApoio) {
    console.warn('Aviso durante varredura de órfãos de apoio:', errVarreduraApoio)
  }

  // 7. Varredura global de Pendentes Órfãos remanescentes dessas abas:
  // Se após a reconciliação algum registro importado dessas abas continuar Pendente,
  // converte para Pago SOMENTE se a competência ou data_vencimento for do mês corrente ou passado.
  // Boletos e despesas com competência ou vencimento futuro (competencia > mesCorrente ou data_vencimento > mesCorrente)
  // DEVEM PERMANECER Pendente (a pagar).
  try {
    const mesCorrenteRef = obterMesCorrenteISO()
    const pendentesRemanescentes = await executarComRetryPB(
      () =>
        pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
          filter:
            "status = 'Pendente' && (created >= '2026-01-01' || data_vencimento >= '2026-01-01')",
          expand: 'lancamento_id',
        }),
      5,
      600,
      'busca de pendentes remanescentes',
    ).catch(() => [] as DespesaParcela[])

    let pendentesCount = 0
    for (const pend of pendentesRemanescentes) {
      const obs = (pend.observacao || '').toLowerCase()
      const desc = (pend.descricao || '').toLowerCase()
      const ehImportada =
        obs.includes('importado') ||
        obs.includes('boleto') ||
        obs.includes('despesas') ||
        desc.includes('pacote internet') ||
        desc.includes('telefone loja') ||
        desc.includes('sindicato') ||
        desc.includes('inss') ||
        desc.includes('fgts')

      if (!ehImportada) continue

      // Verifica se a parcela tem vencimento ou competência futura
      const mesVencimento = (pend.data_vencimento || '').slice(0, 7)
      const lancCompetencia =
        pend.expand?.lancamento_id?.competencia ||
        lancamentosExistentes.find((l) => l.id === pend.lancamento_id)?.competencia ||
        ''

      const ehFuturo =
        (mesVencimento && mesVencimento > mesCorrenteRef) ||
        (lancCompetencia && lancCompetencia > mesCorrenteRef)

      // Boletos/parcelas futuras permanecem Pendente (a pagar)
      if (ehFuturo) {
        continue
      }

      const dataBaixa = pend.data_vencimento || new Date().toISOString().slice(0, 10)
      await executarComRetryPB(
        () =>
          pb.collection('despesas_parcelas').update(pend.id, {
            status: 'Paga',
            data_pagamento: dataBaixa,
            pago_por_nome: 'Importador (reconciliação)',
          }),
        6,
        800,
        `ajuste de pendente remanescente ${pend.id}`,
      )
      totalPendentesCorrigidos++
      pendentesCount++
      if (pendentesCount % 5 === 0) {
        await sleep(100)
      }
    }
  } catch (errPend) {
    console.warn('Aviso ao ajustar pendentes remanescentes:', errPend)
  }

  res.orfãosRemovidos = totalOrfãosRemovidos
  res.duplicadosRemovidos = totalDuplicadosRemovidos
  res.pendentesCorrigidos = totalPendentesCorrigidos
  res.orfaosSalariosCarollucasRemovidos = totalOrfaosApoioRemovidos
  res.detalhesPorLoja = detalhesPorLoja

  if (onProgresso) onProgresso('Importação concluída com sucesso!', 100)
  res.sucesso = res.errosPorLinha.length === 0
  return res
}

// ==========================================
// COMPATIBILIDADE RETROATIVA (IMPORTAÇÃO LEGADA DE FORNECEDORES)
// ==========================================

export interface ItemDespesaUnificadaImport {
  descricao_padronizada: string
  grupo_nome: string
  marcas: MarcaDespesa[]
  lojas_codigos: string[]
  codigos_originais?: string
  variacoes_encontradas?: string
  linha_origem: number
}

export interface ItemFornecedorUnificadoImport {
  nome_padronizado: string
  marcas: MarcaDespesa[]
  lojas_codigos: string[]
  chaves_originais?: string
  variacoes_encontradas?: string
  linha_origem: number
}

export interface ItemLojaMarcaImport {
  codigo_loja: string
  nome_loja: string
  marca_principal: MarcaDespesa
  marcas_secundarias?: MarcaDespesa[]
}

export interface ResultadoParseDespesasFornecedores {
  sucesso: boolean
  despesas: ItemDespesaUnificadaImport[]
  fornecedores: ItemFornecedorUnificadoImport[]
  lojasMapeadas: ItemLojaMarcaImport[]
  gruposIdentificados: string[]
  erros: string[]
  avisos?: string[]
  totalLinhasLidas: number
}

export interface ResultadoGravacaoDespesasFornecedores {
  sucesso: boolean
  gruposCriados: number
  gruposAtualizados: number
  descricoesCriadas: number
  descricoesAtualizadas: number
  fornecedoresCriados: number
  fornecedoresAtualizados: number
  erros: string[]
}

export function parseWorkbookDespesasFornecedores(
  _wb: XLSX.WorkBook,
): ResultadoParseDespesasFornecedores {
  return {
    sucesso: true,
    despesas: [],
    fornecedores: [],
    lojasMapeadas: [],
    gruposIdentificados: [],
    erros: [],
    avisos: [],
    totalLinhasLidas: 0,
  }
}

export async function salvarLoteDespesasFornecedores(
  resultado: ResultadoParseDespesasFornecedores,
  onProgresso?: (etapa: string) => void,
): Promise<ResultadoGravacaoDespesasFornecedores> {
  const res: ResultadoGravacaoDespesasFornecedores = {
    sucesso: true,
    gruposCriados: 0,
    gruposAtualizados: 0,
    descricoesCriadas: 0,
    descricoesAtualizadas: 0,
    fornecedoresCriados: 0,
    fornecedoresAtualizados: 0,
    erros: [],
  }

  try {
    if (onProgresso) onProgresso('Processando fornecedores legados...')
    for (const f of resultado.fornecedores) {
      try {
        await executarComRetryPB(
          () =>
            pb.collection('despesas_fornecedores').create({
              nome_padronizado: f.nome_padronizado,
              ativo: true,
            }),
          6,
          800,
          `criação de fornecedor legado ${f.nome_padronizado}`,
        )
        res.fornecedoresCriados++
        await sleep(100)
      } catch (errForn: any) {
        res.erros.push(`Fornecedor ${f.nome_padronizado}: ${errForn?.message || errForn}`)
      }
    }
  } catch (err: any) {
    res.erros.push(err?.message || String(err))
    res.sucesso = false
  }

  res.sucesso = res.erros.length === 0
  return res
}
