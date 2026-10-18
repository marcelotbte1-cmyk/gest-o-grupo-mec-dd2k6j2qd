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
  DespesaParcela,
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

export interface ResultadoGravacaoDespesasEBoletos {
  sucesso: boolean
  lancamentosCriados: number
  lancamentosAtualizados: number
  parcelasCriadas: number
  parcelasAtualizadas: number
  fornecedoresCriados: number
  duplicadosIgnorados: number
  errosPorLinha: string[]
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
    const dateObj = new Date(Math.round((val - 25569) * 86400 * 1000))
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

  // Padrão nome do mês + ano, ex: "jan/2026", "janeiro 2026", "fev/26"
  const mesesMap: Record<string, string> = {
    jan: '01',
    janeiro: '01',
    fev: '02',
    fevereiro: '02',
    mar: '03',
    marco: '03',
    abr: '04',
    abril: '04',
    mai: '05',
    maio: '05',
    jun: '06',
    junho: '06',
    jul: '07',
    julho: '07',
    ago: '08',
    agosto: '08',
    set: '09',
    setembro: '09',
    out: '10',
    outubro: '10',
    nov: '11',
    novembro: '11',
    dez: '12',
    dezembro: '12',
  }

  for (const [prefix, mesNum] of Object.entries(mesesMap)) {
    if (str.includes(prefix)) {
      const matchAno = str.match(/\b(20\d{2}|\d{2})\b/)
      if (matchAno) {
        let a = matchAno[1]
        if (a.length === 2) a = `20${a}`
        return `${a}-${mesNum}`
      }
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
  return norm.includes('salario') || norm.includes('salarios')
}

/**
 * Identifica o tipo de aba ("DESPESAS" ou "BOLETOS") ou null se for outra
 */
export function identificarTipoAba(abaNome: string): TipoAbaImportada | null {
  const norm = normalizarTexto(abaNome)
  // Se for aba de salários, não identifica como DESPESAS nem BOLETOS
  if (isAbaSalarios(abaNome)) {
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

export function parseDespesasEBoletosWorkbook(
  workbook: XLSX.WorkBook,
  lojasExistentes: Loja[],
  fornecedoresExistentes: DespesaFornecedor[] = [],
  gruposExistentes: DespesaGrupo[] = [],
  descricoesExistentes: DespesaDescricao[] = [],
): ResultadoParseDespesasEBoletos {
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
    // (1) DESCONSIDERAR ABAS DE SALÁRIOS:
    // O arquivo pode conter aba(s) de salários — ignorar qualquer aba cujo nome
    // contenha "SALARIOS"/"SALÁRIOS" (e variações de acentuação/espaçamento) na leitura;
    // no relatório/resumo do modal, listá-las apenas como "aba ignorada".
    if (isAbaSalarios(sheetName)) {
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
        motivoIgnorada: 'aba ignorada (aba de salários desconsiderada)',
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
              const [anoStr, mesStr] = comp.split('-')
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
          colGrupo = cGrupo
          colDescricao = cDesc
          colCod = cCod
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

      // 2. Itera sobre as linhas de dados da matriz
      let grupoAtual = ''
      for (let r = headerRowIdx + 1; r < rows.length; r++) {
        linhasLidasAba++
        const row = rows[r]
        if (!Array.isArray(row) || row.length === 0) continue

        const rawGrupo = colGrupo >= 0 && row[colGrupo] ? String(row[colGrupo]).trim() : ''
        if (rawGrupo && !rawGrupo.toUpperCase().startsWith('TOTAL')) {
          grupoAtual = rawGrupo
        }

        const rawDesc =
          colDescricao >= 0 && row[colDescricao]
            ? String(row[colDescricao]).trim()
            : colCod >= 0 && row[colCod]
              ? String(row[colCod]).trim()
              : ''

        if (!rawDesc) continue
        const normDesc = normalizarTexto(rawDesc)
        if (
          normDesc.startsWith('total') ||
          normDesc.startsWith('subtotal') ||
          normDesc.includes('total geral') ||
          normDesc === 'cod.' ||
          normDesc === 'despesas'
        ) {
          // Ignora subtotais e cabeçalhos repetidos
          continue
        }

        // Descrição textual padronizada
        const descricaoPadronizada = rawDesc
        const grupoNomeEfetivo = grupoAtual || 'Geral'
        const classificacao = inferirClassificacao(
          `${grupoNomeEfetivo} ${descricaoPadronizada}`,
          'DESPESAS',
        )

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
    // CASO B: ABA BOLETOS (Estrutura Matricial Real)
    // Linha × Coluna de Mês:
    // - Fornecedor na Coluna A de cada linha
    // - Colunas seguintes são Meses (mês a mês >= jan/2026)
    // - Cada célula (fornecedor × mês) com valor válido (>0) gera um boleto pago
    // Fallback: se o arquivo possuir cabeçalho linear (fornecedor + vencimento/valor)
    // -------------------------------------------------------------
    else if (tipoAba === 'BOLETOS') {
      // 1. Tentar detectar cabeçalho matricial (colunas de competência mês a mês)
      let headerMatricialRowIdx = -1
      let colFornecedorMatricial = 0 // Fornecedor fica na Coluna A (índice 0)
      const colunasCompetenciasBoletos: { colIdx: number; competencia: string; dataIso: string }[] =
        []

      // Varre as primeiras 20 linhas para encontrar o cabeçalho matricial
      for (let r = 0; r < Math.min(rows.length, 20); r++) {
        const row = rows[r]
        if (!Array.isArray(row)) continue

        let cFornCandidate = -1
        const comps: { colIdx: number; competencia: string; dataIso: string }[] = []

        row.forEach((cell, idx) => {
          const norm = normalizarTexto(cell)
          if (!norm) return

          if (
            norm === 'fornecedor' ||
            norm.includes('fornecedores') ||
            norm.includes('favorecido') ||
            norm.includes('beneficiario') ||
            norm === 'boletos' ||
            norm === 'boleto'
          ) {
            cFornCandidate = idx
          } else {
            // Testa se a célula é cabeçalho de competência de data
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

        // Se encontrou colunas de competência (ao menos 1 >= 2026)
        if (comps.length > 0) {
          headerMatricialRowIdx = r
          // Se a coluna do rótulo "fornecedor" foi encontrada, usa ela; senão padrão Coluna A (0)
          colFornecedorMatricial = cFornCandidate >= 0 ? cFornCandidate : 0
          colunasCompetenciasBoletos.push(...comps)
          break
        }
      }

      // Se encontrou cabeçalho matricial, processa como matriz Fornecedor (Col A) × Meses
      if (headerMatricialRowIdx >= 0 && colunasCompetenciasBoletos.length > 0) {
        for (let r = headerMatricialRowIdx + 1; r < rows.length; r++) {
          linhasLidasAba++
          const row = rows[r]
          if (!Array.isArray(row) || row.length === 0) continue

          const rawForn =
            colFornecedorMatricial >= 0 && row[colFornecedorMatricial]
              ? String(row[colFornecedorMatricial]).trim()
              : ''
          if (!rawForn) continue

          const normForn = normalizarTexto(rawForn)
          if (
            normForn.startsWith('total') ||
            normForn.startsWith('subtotal') ||
            normForn.includes('total geral') ||
            normForn === 'fornecedor' ||
            normForn === 'fornecedores' ||
            normForn === 'boletos' ||
            normForn === 'cod.'
          ) {
            // Ignora linhas de totalização ou cabeçalho repetido
            continue
          }

          // Normalização do fornecedor na coluna A
          const nomeFornPadronizado = normalizarNomeFornecedor(rawForn)
          fornecedoresDetectadosSet.add(nomeFornPadronizado)

          const fornObj = mapaFornecedoresPorNome.get(nomeFornPadronizado)
          const classificacao = inferirClassificacao(rawForn, 'BOLETOS')

          // Para cada coluna de mês >= jan/2026
          for (const colComp of colunasCompetenciasBoletos) {
            const cellValor = row[colComp.colIdx]
            const valor = parseNumeroSeguro(cellValor)

            // Ignorar células vazias, R$ 0,00 e erros de fórmula (#REF!, #VALUE!)
            if (valor <= 0) continue

            const ano = parseInt(colComp.competencia.split('-')[0], 10)
            const mes = parseInt(colComp.competencia.split('-')[1], 10)
            const dataEfetiva = colComp.dataIso // 2026-XX-01

            const chaveDedup = gerarChaveDeduplicacao({
              lojaId: lojaObj.id,
              identificadorItem: nomeFornPadronizado,
              data: dataEfetiva,
              parcela: '1/1',
              valor,
            })

            const itemLanc: ItemLancamentoImportado = {
              tipoAba: 'BOLETOS',
              abaNome: sheetName,
              lojaCodigo: codigoLx,
              lojaId: lojaObj.id,
              lojaNome: lojaObj.nome,
              data: dataEfetiva,
              competencia: colComp.competencia,
              ano,
              mes,
              classificacao,
              fornecedorNomeOriginal: rawForn,
              fornecedorNomePadronizado: nomeFornPadronizado,
              fornecedorId: fornObj?.id,
              valor,
              observacao: `Boleto ${nomeFornPadronizado} (${sheetName} - competência ${colComp.competencia})`,
              dataVencimento: dataEfetiva,
              // Regime de caixa: status PAGO, data da baixa = mês da coluna (primeiro dia do mês)
              dataPagamento: dataEfetiva,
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
      } else {
        // Fallback: cabeçalho linear clássico (fornecedor, valor, vencimento, pagamento)
        let headerLinearRowIdx = -1
        let colForn = -1
        let colValor = -1
        let colVenc = -1
        let colPagto = -1
        let colParc = -1
        let colDesc = -1

        for (let r = 0; r < Math.min(rows.length, 20); r++) {
          const row = rows[r]
          if (!Array.isArray(row)) continue

          let cForn = -1
          let cValor = -1
          let cVenc = -1
          let cPagto = -1
          let cParc = -1
          let cDesc = -1

          row.forEach((cell, idx) => {
            const norm = normalizarTexto(cell)
            if (!norm) return

            if (
              norm.includes('fornecedor') ||
              norm.includes('favorecido') ||
              norm.includes('razao') ||
              norm.includes('beneficiario')
            ) {
              cForn = idx
            } else if (
              norm.includes('valor') ||
              norm === 'total' ||
              norm.includes('vlr') ||
              norm.includes('valor boleto')
            ) {
              cValor = idx
            } else if (
              norm.includes('venc') ||
              norm.includes('vencimento') ||
              norm.includes('dt venc')
            ) {
              cVenc = idx
            } else if (
              norm.includes('pagto') ||
              norm.includes('pagamento') ||
              norm.includes('dt pag') ||
              norm.includes('data baixa')
            ) {
              cPagto = idx
            } else if (norm.includes('parc') || norm.includes('parcela')) {
              cParc = idx
            } else if (
              norm.includes('desc') ||
              norm.includes('historico') ||
              norm.includes('observacao')
            ) {
              cDesc = idx
            }
          })

          if (cForn >= 0 && (cValor >= 0 || cVenc >= 0)) {
            headerLinearRowIdx = r
            colForn = cForn
            colValor = cValor
            colVenc = cVenc
            colPagto = cPagto
            colParc = cParc
            colDesc = cDesc
            break
          }
        }

        if (headerLinearRowIdx < 0) {
          avisos.push(
            `Aba "${sheetName}" (BOLETOS): cabeçalho matricial (meses) ou linear não identificado.`,
          )
          continue
        }

        for (let r = headerLinearRowIdx + 1; r < rows.length; r++) {
          linhasLidasAba++
          const row = rows[r]
          if (!Array.isArray(row) || row.length === 0) continue

          const rawForn = colForn >= 0 && row[colForn] ? String(row[colForn]).trim() : ''
          if (!rawForn) continue

          const normForn = normalizarTexto(rawForn)
          if (
            normForn.startsWith('total') ||
            normForn.startsWith('subtotal') ||
            normForn.includes('total geral') ||
            normForn.includes('fornecedor')
          ) {
            continue
          }

          const valor = colValor >= 0 ? parseNumeroSeguro(row[colValor]) : 0
          if (valor <= 0) continue

          const rawVenc = colVenc >= 0 ? row[colVenc] : null
          const dataVenc = parseDataPlanilha(rawVenc)

          if (dataVenc && dataVenc < '2026-01-01') {
            continue
          }

          const rawPagto = colPagto >= 0 ? row[colPagto] : null
          const dataPagto = parseDataPlanilha(rawPagto)

          if (dataPagto && dataPagto < '2026-01-01' && (!dataVenc || dataVenc < '2026-01-01')) {
            continue
          }

          const dataEfetiva = dataPagto || dataVenc || '2026-01-01'
          const competencia = dataEfetiva.slice(0, 7)
          const ano = parseInt(competencia.slice(0, 4), 10)
          const mes = parseInt(competencia.slice(5, 7), 10)

          if (ano < 2026) continue

          const rawParc = colParc >= 0 ? row[colParc] : null
          const rawDesc = colDesc >= 0 ? row[colDesc] : ''
          const infoParcela = extrairInfoParcela(rawParc) || extrairInfoParcela(rawDesc)

          const numeroParcela = infoParcela?.numero || 1
          const totalParcelas = Math.min(Math.max(infoParcela?.total || 1, 1), 5)
          const identificadorParcela =
            infoParcela?.identificador || `${numeroParcela}/${totalParcelas}`

          const nomeFornPadronizado = normalizarNomeFornecedor(rawForn)
          fornecedoresDetectadosSet.add(nomeFornPadronizado)

          const fornObj = mapaFornecedoresPorNome.get(nomeFornPadronizado)
          const dataVencEfetiva = dataVenc || dataEfetiva
          const dataPagamentoEfetiva = dataPagto || dataVencEfetiva
          const statusParcela: 'Pendente' | 'Paga' = 'Paga'

          const classificacao = inferirClassificacao(
            `${rawForn} ${String(rawDesc || '')}`,
            'BOLETOS',
          )

          const chaveDedup = gerarChaveDeduplicacao({
            lojaId: lojaObj.id,
            identificadorItem: nomeFornPadronizado,
            data: dataVencEfetiva,
            parcela: identificadorParcela,
            valor,
          })

          const itemLanc: ItemLancamentoImportado = {
            tipoAba: 'BOLETOS',
            abaNome: sheetName,
            lojaCodigo: codigoLx,
            lojaId: lojaObj.id,
            lojaNome: lojaObj.nome,
            data: dataEfetiva,
            competencia,
            ano,
            mes,
            classificacao,
            fornecedorNomeOriginal: rawForn,
            fornecedorNomePadronizado: nomeFornPadronizado,
            fornecedorId: fornObj?.id,
            valor,
            observacao: rawDesc
              ? `${rawDesc} (Boleto ${sheetName})`
              : `Boleto importado de ${sheetName}`,
            dataVencimento: dataVenc || dataEfetiva,
            dataPagamento: dataPagamentoEfetiva,
            statusParcela,
            numeroParcela,
            totalParcelas,
            identificadorParcela,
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
// GRAVAÇÃO IDEMPOTENTE NO POCKETBASE
// ==========================================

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

  // 1. Carregar dados existentes para checagem rápida em memória
  if (onProgresso) onProgresso('Carregando fornecedores e lançamentos existentes...', 5)

  const [fornecedoresExistentes, lancamentosExistentes, parcelasExistentes] = await Promise.all([
    pb
      .collection('despesas_fornecedores')
      .getFullList<DespesaFornecedor>({ sort: 'nome_padronizado' })
      .catch(() => [] as DespesaFornecedor[]),
    pb
      .collection('despesas_lancamentos')
      .getFullList<DespesaLancamento>({
        filter: "ano >= 2026 || created >= '2026-01-01'",
      })
      .catch(() => [] as DespesaLancamento[]),
    pb
      .collection('despesas_parcelas')
      .getFullList<DespesaParcela>({
        filter: "data_vencimento >= '2026-01-01' || created >= '2026-01-01'",
      })
      .catch(() => [] as DespesaParcela[]),
  ])

  // Mapas de fornecedores
  const mapaFornecedorPorNome = new Map<string, DespesaFornecedor>()
  for (const f of fornecedoresExistentes) {
    mapaFornecedorPorNome.set(normalizarNomeFornecedor(f.nome_padronizado), f)
  }

  // (3) REIMPORTAÇÃO ATUALIZA REGISTROS EXISTENTES:
  // Mapas de registros existentes indexados pela chave de deduplicação idempotente
  // para permitir atualização in-place de status, data de pagamento e correção de fornecedor
  const mapaLancamentosPorChave = new Map<string, DespesaLancamento>()
  // Índice alternativo por loja + data + valor centavos (para reconciliar registros órfãos ou com fornecedor diferente)
  const mapaLancamentosPorLojaDataValor = new Map<string, DespesaLancamento[]>()

  for (const l of lancamentosExistentes) {
    const nomeId =
      l.fornecedor_nome ||
      l.expand?.fornecedor_id?.nome_padronizado ||
      l.expand?.descricao_id?.descricao_padronizada ||
      l.observacao ||
      ''
    const dataIso = (l.data || '').slice(0, 10)
    const centavos = Math.round((l.valor || 0) * 100)

    if (nomeId) {
      const k = gerarChaveDeduplicacao({
        lojaId: l.loja_id,
        identificadorItem: nomeId,
        data: dataIso,
        parcela: `${l.qtd_parcelas || 1}/${l.qtd_parcelas || 1}`,
        valor: l.valor,
      })
      if (!mapaLancamentosPorChave.has(k)) {
        mapaLancamentosPorChave.set(k, l)
      }
    }

    const altKey = `${l.loja_id}_${dataIso}_${centavos}`
    const listaAlt = mapaLancamentosPorLojaDataValor.get(altKey) || []
    listaAlt.push(l)
    mapaLancamentosPorLojaDataValor.set(altKey, listaAlt)
  }

  const mapaParcelasPorChave = new Map<string, DespesaParcela>()
  const mapaParcelasPorLojaDataValor = new Map<string, DespesaParcela[]>()

  for (const p of parcelasExistentes) {
    const nomeId = p.fornecedor_nome || p.descricao || ''
    const dataIso = (p.data_vencimento || p.data_pagamento || '').slice(0, 10)
    const centavos = Math.round((p.valor || 0) * 100)

    const k = gerarChaveDeduplicacao({
      lojaId: p.loja_id,
      identificadorItem: nomeId,
      data: dataIso,
      parcela: p.identificador_parcela || `${p.numero_parcela}/${p.total_parcelas}`,
      valor: p.valor,
    })
    if (!mapaParcelasPorChave.has(k)) {
      mapaParcelasPorChave.set(k, p)
    }

    const altKey = `${p.loja_id}_${dataIso}_${centavos}`
    const listaAlt = mapaParcelasPorLojaDataValor.get(altKey) || []
    listaAlt.push(p)
    mapaParcelasPorLojaDataValor.set(altKey, listaAlt)
  }

  // Chaves processadas dentro desta rodada de execução para evitar atualizar o mesmo registro mais de uma vez
  const chavesProcessadasNestaRodada = new Set<string>()

  // 2. Criação automática de novos fornecedores que ainda não existem
  if (onProgresso) onProgresso('Criando novos fornecedores identificados...', 15)

  for (const nomeForn of resultadoParse.fornecedoresDetectados) {
    const key = normalizarNomeFornecedor(nomeForn)
    if (!key || mapaFornecedorPorNome.has(key)) continue

    try {
      const novo = await pb.collection('despesas_fornecedores').create<DespesaFornecedor>({
        nome_padronizado: nomeForn,
        ativo: true,
        observacoes: 'Cadastrado automaticamente via importação de Despesas/Boletos',
      })
      mapaFornecedorPorNome.set(key, novo)
      res.fornecedoresCriados++
    } catch (err: any) {
      console.warn(`Erro ao criar fornecedor ${nomeForn}:`, err)
      res.errosPorLinha.push(`Fornecedor "${nomeForn}": ${err?.message || err}`)
    }
  }

  // 3. Gravação dos lançamentos e parcelas
  const total = resultadoParse.lancamentosValidos.length
  let processados = 0

  for (const item of resultadoParse.lancamentosValidos) {
    processados++
    if (processados % 10 === 0 && onProgresso) {
      const pct = Math.min(20 + Math.round((processados / total) * 75), 95)
      onProgresso(`Gravando lançamentos (${processados}/${total})...`, pct)
    }

    // Evita reprocessar a mesma chave mais de uma vez dentro do mesmo lote
    if (chavesProcessadasNestaRodada.has(item.chaveDedup)) {
      res.duplicadosIgnorados++
      continue
    }

    const dataVenc = item.dataVencimento || item.data
    const dataPagto = item.dataPagamento || item.dataVencimento || item.data
    const statusParc = 'Paga' as const

    // (3) REIMPORTAÇÃO ATUALIZA REGISTROS EXISTENTES:
    // A deduplicação idempotente permanece (reimportar o mesmo arquivo deve inserir zero linhas novas),
    // MAS quando o lançamento/parcela já existir (chave de deduplicação casar),
    // ATUALIZAR status de pagamento, fornecedor correto e data de baixa conforme o item (2) —
    // não duplicar, atualizar. O relatório final distingue inserções de atualizações.
    let parcelaExistente = mapaParcelasPorChave.get(item.chaveDedup)
    let lancamentoExistente = mapaLancamentosPorChave.get(item.chaveDedup)

    // Se não casou pela chave estrita com o nome do fornecedor (ex.: registro órfão gravado anteriormente com fornecedor vazio ou diferente),
    // busca pela chave alternativa de loja + data + centavos caso seja boleto ou lançamento importado daquela loja
    if (!parcelaExistente && item.tipoAba === 'BOLETOS') {
      const altKey = `${item.lojaId}_${dataVenc}_${Math.round(item.valor * 100)}`
      const candidatos = mapaParcelasPorLojaDataValor.get(altKey)
      if (candidatos && candidatos.length > 0) {
        // Encontra o primeiro candidato ainda não processado
        const cand = candidatos.find((c) => !chavesProcessadasNestaRodada.has(c.id))
        if (cand) {
          parcelaExistente = cand
          if (cand.lancamento_id) {
            lancamentoExistente = lancamentosExistentes.find((l) => l.id === cand.lancamento_id)
          }
        }
      }
    }

    if (parcelaExistente) {
      try {
        const nomeFornCorreto = item.fornecedorNomePadronizado || item.fornecedorNomeOriginal || ''
        let fornIdCorreto = item.fornecedorId
        if (nomeFornCorreto && !fornIdCorreto) {
          const fObj = mapaFornecedorPorNome.get(normalizarNomeFornecedor(nomeFornCorreto))
          if (fObj) fornIdCorreto = fObj.id
        }

        const patchParcela: Partial<DespesaParcela> = {
          status: 'Paga',
          data_pagamento: dataPagto,
          data_vencimento: dataVenc,
          pago_por_id: usuarioId || parcelaExistente.pago_por_id || null,
          pago_por_nome: usuarioNome || parcelaExistente.pago_por_nome || 'Importador',
        }

        // Se for boleto e tiver fornecedor correto da coluna A, atualiza na parcela
        if (nomeFornCorreto && parcelaExistente.fornecedor_nome !== nomeFornCorreto) {
          patchParcela.fornecedor_nome = nomeFornCorreto
          if (fornIdCorreto) patchParcela.fornecedor_id = fornIdCorreto
          patchParcela.descricao = nomeFornCorreto
          patchParcela.tipo = 'fornecedor'
        }

        await pb.collection('despesas_parcelas').update(parcelaExistente.id, patchParcela)
        res.parcelasAtualizadas++

        // Se houver lançamento pai existente, também atualiza fornecedor, tipo e status
        if (lancamentoExistente) {
          const patchLanc: any = {
            atualizado_por_id: usuarioId || null,
            atualizado_por_nome: usuarioNome || 'Importador',
            data: item.data,
            competencia: item.competencia,
            ano: item.ano,
            mes: item.mes,
          }
          if (item.tipoAba === 'BOLETOS') {
            patchLanc.tipo = 'fornecedor'
            if (nomeFornCorreto) patchLanc.fornecedor_nome = nomeFornCorreto
            if (fornIdCorreto) patchLanc.fornecedor_id = fornIdCorreto
            if (item.observacao) patchLanc.observacao = item.observacao
          }
          await pb.collection('despesas_lancamentos').update(lancamentoExistente.id, patchLanc)
          res.lancamentosAtualizados++
        }

        chavesProcessadasNestaRodada.add(item.chaveDedup)
        chavesProcessadasNestaRodada.add(parcelaExistente.id)
        continue
      } catch (err: any) {
        console.error(`Erro ao atualizar registro existente (${item.chaveDedup}):`, err)
        res.errosPorLinha.push(
          `Aba ${item.abaNome} (${item.lojaCodigo} - R$ ${item.valor.toFixed(2)}): ${err?.message || err}`,
        )
        continue
      }
    }

    // Se tiver fornecedor, vincula com o ID do fornecedor do mapa
    let fornecedorId = item.fornecedorId
    let fornecedorNome = item.fornecedorNomePadronizado || item.fornecedorNomeOriginal || ''
    if (fornecedorNome && !fornecedorId) {
      const fObj = mapaFornecedorPorNome.get(normalizarNomeFornecedor(fornecedorNome))
      if (fObj) {
        fornecedorId = fObj.id
        fornecedorNome = fObj.nome_padronizado
      }
    }

    const tipoFinal = item.tipoAba === 'BOLETOS' ? 'fornecedor' : 'despesa'

    try {
      // 1. Grava o lançamento pai em despesas_lancamentos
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
      if (fornecedorId) payloadLanc.fornecedor_id = fornecedorId
      if (fornecedorNome) payloadLanc.fornecedor_nome = fornecedorNome

      const lancCriado = await pb
        .collection('despesas_lancamentos')
        .create<DespesaLancamento>(payloadLanc)
      res.lancamentosCriados++

      // 2. Grava a parcela correspondente em despesas_parcelas
      // Gravada com status PAGO e data_pagamento na data da baixa
      const descParcela =
        item.descricaoNome ||
        fornecedorNome ||
        (item.tipoAba === 'BOLETOS' ? 'Conta de fornecedor' : 'Despesa')

      const payloadParc: any = {
        lancamento_id: lancCriado.id,
        loja_id: item.lojaId,
        tipo: tipoFinal,
        classificacao: item.classificacao,
        fornecedor_id: fornecedorId || null,
        fornecedor_nome: fornecedorNome || '',
        descricao: descParcela,
        numero_parcela: item.numeroParcela || 1,
        total_parcelas: item.totalParcelas || 1,
        identificador_parcela: item.identificadorParcela || '1/1',
        valor: item.valor,
        data_vencimento: dataVenc,
        status: statusParc,
        data_pagamento: dataPagto,
        pago_por_id: usuarioId || null,
        pago_por_nome: usuarioNome || 'Importador',
        observacao: item.observacao || '',
      }

      const parcCriada = await pb
        .collection('despesas_parcelas')
        .create<DespesaParcela>(payloadParc)
      res.parcelasCriadas++

      // Registra no mapa local para evitar duplicatas em linhas subsequentes
      mapaParcelasPorChave.set(item.chaveDedup, parcCriada)
      mapaLancamentosPorChave.set(item.chaveDedup, lancCriado)
      chavesProcessadasNestaRodada.add(item.chaveDedup)
    } catch (err: any) {
      console.error(`Erro ao gravar lançamento (${item.lojaCodigo} - ${item.valor}):`, err)
      res.errosPorLinha.push(
        `Aba ${item.abaNome} (${item.lojaCodigo} - R$ ${item.valor.toFixed(2)}): ${err?.message || err}`,
      )
    }
  }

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
  _resultado: ResultadoParseDespesasFornecedores,
  _onProgresso?: (etapa: string) => void,
): Promise<ResultadoGravacaoDespesasFornecedores> {
  return {
    sucesso: true,
    gruposCriados: 0,
    gruposAtualizados: 0,
    descricoesCriadas: 0,
    descricoesAtualizadas: 0,
    fornecedoresCriados: 0,
    fornecedoresAtualizados: 0,
    erros: [],
  }
}
