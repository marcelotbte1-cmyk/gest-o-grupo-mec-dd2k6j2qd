/**
 * Parser Determinístico para Planilha de Contratos de Locação
 * Arquivo: "10.CONTRATOS LOCAÇÃO.xlsx"
 *
 * Mapeamento estrito sem heurística:
 *
 * Linha 1 (cabeçalho - 14 colunas fixas nesta ordem):
 * 0: Loja (ex: "L1", "L2", "Loja 01", ...)
 * 1: Metragem (número m²)
 * 2: Reajuste (número percentual como 0.04 ou texto como "IPCA", "IGP-DI", "IGP-M")
 * 3: Aluguel minimo (número R$/mês)
 * 4: Alug/m2 Inicial (número R$/m²)
 * 5: Inicio (Data de início do contrato)
 * 6: Vencimento (Data de vencimento)
 * 7: Negociação Renovatória (Data de início da negociação renovatória)
 * 8: Mês base IGP-M (Texto livre tipo "Jul/24 IGP-DI", "fev-23 IPCA" ou data)
 * 9: 1º Reajuste (número)
 * 10: 2º reajuste (número)
 * 11: 3º Reajuste (número)
 * 12: 4º Reajuste (número)
 * 13: 5º Reajuste (número)
 *
 * Regras do parser:
 * - Determinístico: índice fixo de coluna (0 a 13).
 * - Coluna 2 "Reajuste":
 *   * Se for numérico (ou converter para número <= 1): tipo = 'percentual_fixo', percentual = valor (ex: 0.04 = 4%).
 *   * Se for texto (IPCA, IGP-DI, IGP-M): tipo = 'indice', indice = texto normalizado.
 * - Coluna 8 "Mês base IGP-M":
 *   * Extrair mês/ano para mes_base_reajuste (ex: "Jul/24", "fev-23", "jul/2021").
 *   * Se contiver nome de índice (IGP-DI, IPCA, IGP-M) e a coluna Reajuste não tiver especificado índice, deduzir.
 * - Datas: tratar números seriais do XLSX e strings ISO/BR para 'YYYY-MM-DD'.
 */

import * as XLSX from 'xlsx'
import type { TipoReajusteContrato } from '@/types'

export interface ItemContratoLocacaoImportado {
  linhaPlanilha: number
  lojaCodigo: string // 'L1', 'L2' ... ou 'Loja 01'
  lojaNomeSugerido?: string
  metragem?: number
  tipo_reajuste?: TipoReajusteContrato
  indice_reajuste?: string
  percentual_reajuste?: number
  mes_base_reajuste?: string
  aluguel_minimo?: number
  aluguel_m2_inicial?: number
  data_inicio?: string
  data_vencimento?: string
  data_negociacao_renovatoria?: string
  reajuste_1?: number
  reajuste_2?: number
  reajuste_3?: number
  reajuste_4?: number
  reajuste_5?: number
  observacoes?: string
}

export interface ResultadoParseContratosLocacao {
  sucesso: boolean
  itens: ItemContratoLocacaoImportado[]
  erros: string[]
  totalLojas: number
}

/**
 * Converte valor numérico serial ou string do XLSX para formato YYYY-MM-DD
 */
export function normalizarDataXlsx(val: any): string | undefined {
  if (val === null || val === undefined || val === '') return undefined

  // Se for objeto Date
  if (val instanceof Date && !isNaN(val.getTime())) {
    const ano = val.getUTCFullYear()
    const mes = String(val.getUTCMonth() + 1).padStart(2, '0')
    const dia = String(val.getUTCDate()).padStart(2, '0')
    return `${ano}-${mes}-${dia}`
  }

  // Se for número serial do Excel
  if (typeof val === 'number') {
    const d = XLSX.SSF.parse_date_code(val)
    if (d && d.y && d.m && d.d) {
      const ano = d.y
      const mes = String(d.m).padStart(2, '0')
      const dia = String(d.d).padStart(2, '0')
      return `${ano}-${mes}-${dia}`
    }
  }

  const str = String(val).trim()
  if (!str) return undefined

  // Match YYYY-MM-DD
  const matchIso = str.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (matchIso) {
    return `${matchIso[1]}-${matchIso[2]}-${matchIso[3]}`
  }

  // Match DD/MM/YYYY
  const matchBr = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (matchBr) {
    const dia = String(matchBr[1]).padStart(2, '0')
    const mes = String(matchBr[2]).padStart(2, '0')
    const ano = matchBr[3]
    return `${ano}-${mes}-${dia}`
  }

  // Match string do tipo "Mon Jul 01 2024 ..."
  const parsedDate = new Date(str)
  if (!isNaN(parsedDate.getTime())) {
    const ano = parsedDate.getUTCFullYear()
    const mes = String(parsedDate.getUTCMonth() + 1).padStart(2, '0')
    const dia = String(parsedDate.getUTCDate()).padStart(2, '0')
    return `${ano}-${mes}-${dia}`
  }

  return undefined
}

/**
 * Converte célula para valor numérico sanitizado
 */
export function parseNumero(val: any): number | undefined {
  if (val === null || val === undefined || val === '') return undefined
  if (typeof val === 'number') {
    return isNaN(val) ? undefined : val
  }
  let s = String(val).trim()
  if (s === '-' || s === 'R$ -') return undefined
  s = s.replace(/R\$\s*/g, '').replace(/\s+/g, '')

  if (s.includes(',') && s.includes('.')) {
    if (s.indexOf('.') < s.indexOf(',')) {
      s = s.replace(/\./g, '').replace(',', '.')
    } else {
      s = s.replace(/,/g, '')
    }
  } else if (s.includes(',')) {
    s = s.replace(',', '.')
  }

  const n = parseFloat(s)
  return isNaN(n) ? undefined : n
}

/**
 * Extrai dados da coluna Mês base (ex: "Jul/24 IGP-DI", "fev-23 IPCA")
 */
export function extrairMesBaseEIndice(textoMesBase: any): {
  mesBase?: string
  indiceDetectado?: string
} {
  if (textoMesBase === null || textoMesBase === undefined || textoMesBase === '') {
    return {}
  }

  // Se for data/serial do Excel
  if (typeof textoMesBase === 'number' || textoMesBase instanceof Date) {
    const dataIso = normalizarDataXlsx(textoMesBase)
    if (dataIso) {
      const [ano, mes] = dataIso.split('-')
      const nomesMes = [
        'jan',
        'fev',
        'mar',
        'abr',
        'mai',
        'jun',
        'jul',
        'ago',
        'set',
        'out',
        'nov',
        'dez',
      ]
      const mesNum = parseInt(mes, 10) - 1
      const mesAbrev = nomesMes[mesNum] || mes
      return { mesBase: `${mesAbrev}/${ano}` }
    }
  }

  const str = String(textoMesBase).trim()
  if (!str) return {}

  let indiceDetectado: string | undefined
  const upper = str.toUpperCase()
  if (upper.includes('IGP-DI')) indiceDetectado = 'IGP-DI'
  else if (upper.includes('IGP-M') || upper.includes('IGPM')) indiceDetectado = 'IGP-M'
  else if (upper.includes('IPCA')) indiceDetectado = 'IPCA'

  // Limpa o índice do texto para deixar apenas a referência de mês/ano
  let limpo = str
  if (indiceDetectado) {
    limpo = limpo.replace(new RegExp(indiceDetectado, 'ig'), '').trim()
  }

  return {
    mesBase: limpo || str,
    indiceDetectado,
  }
}

/**
 * Lê o workbook XLSX de contratos de locação
 */
export function lerWorkbookContratosLocacao(
  workbook: XLSX.WorkBook,
): ResultadoParseContratosLocacao {
  const erros: string[] = []
  const itens: ItemContratoLocacaoImportado[] = []

  const sheetName = workbook.SheetNames[0]
  if (!sheetName || !workbook.Sheets[sheetName]) {
    return {
      sucesso: false,
      itens: [],
      erros: ['A planilha não contém nenhuma aba legível.'],
      totalLojas: 0,
    }
  }

  const sheet = workbook.Sheets[sheetName]
  const data: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null })

  if (data.length < 2) {
    return {
      sucesso: false,
      itens: [],
      erros: ['A planilha está vazia ou não contém linhas de dados.'],
      totalLojas: 0,
    }
  }

  // Localiza linha de cabeçalho
  let headerRowIdx = -1
  for (let r = 0; r < Math.min(data.length, 5); r++) {
    const row = data[r]
    if (!row) continue
    const rowStr = row.map((c) => String(c || '').toLowerCase()).join(' ')
    if (
      rowStr.includes('loja') &&
      (rowStr.includes('metragem') || rowStr.includes('reajuste') || rowStr.includes('aluguel'))
    ) {
      headerRowIdx = r
      break
    }
  }

  // Se não encontrar por texto, assume linha 0 como cabeçalho se data.length >= 2
  const startRow = headerRowIdx >= 0 ? headerRowIdx + 1 : 1

  for (let r = startRow; r < data.length; r++) {
    const row = data[r]
    if (!row || row.length === 0) continue

    const lojaRaw = String(row[0] || '').trim()
    if (!lojaRaw) continue // ignora linha em branco

    // Pular linhas de totais ou rodapé
    const lojaUpper = lojaRaw.toUpperCase()
    if (
      lojaUpper.includes('TOTAL') ||
      lojaUpper.includes('RESUMO') ||
      lojaUpper.includes('MÉDIA')
    ) {
      continue
    }

    const metragem = parseNumero(row[1])

    // Coluna 2: Reajuste (número ou texto)
    const reajusteRaw = row[2]
    let tipoReajuste: TipoReajusteContrato | undefined
    let indiceReajuste: string | undefined
    let percentualReajuste: number | undefined

    if (typeof reajusteRaw === 'number') {
      tipoReajuste = 'percentual_fixo'
      percentualReajuste = reajusteRaw
    } else if (
      reajusteRaw !== null &&
      reajusteRaw !== undefined &&
      String(reajusteRaw).trim() !== ''
    ) {
      const sReaj = String(reajusteRaw).trim()
      const nReaj = parseNumero(sReaj)
      // Se converte para número e é menor ou igual a 1 (ou porcentagem explícita com %)
      if (nReaj !== undefined && (nReaj <= 1 || sReaj.includes('%'))) {
        tipoReajuste = 'percentual_fixo'
        percentualReajuste = sReaj.includes('%') ? nReaj / 100 : nReaj
      } else {
        const up = sReaj.toUpperCase()
        if (up.includes('IPCA')) {
          tipoReajuste = 'indice'
          indiceReajuste = 'IPCA'
        } else if (up.includes('IGP-DI')) {
          tipoReajuste = 'indice'
          indiceReajuste = 'IGP-DI'
        } else if (up.includes('IGP-M') || up.includes('IGPM')) {
          tipoReajuste = 'indice'
          indiceReajuste = 'IGP-M'
        } else {
          tipoReajuste = 'indice'
          indiceReajuste = sReaj
        }
      }
    }

    const aluguelMinimo = parseNumero(row[3])
    const aluguelM2Inicial = parseNumero(row[4])
    const dataInicio = normalizarDataXlsx(row[5])
    const dataVencimento = normalizarDataXlsx(row[6])
    const dataNegociacao = normalizarDataXlsx(row[7])

    // Coluna 8: Mês base IGP-M
    const mesBaseRaw = row[8]
    const infoMesBase = extrairMesBaseEIndice(mesBaseRaw)
    const mesBaseReajuste = infoMesBase.mesBase

    // Se o índice não foi determinado pela coluna Reajuste, tentar deduzir da coluna Mês base
    if (!indiceReajuste && infoMesBase.indiceDetectado) {
      if (!tipoReajuste) tipoReajuste = 'indice'
      if (tipoReajuste === 'indice') {
        indiceReajuste = infoMesBase.indiceDetectado
      }
    }

    const r1 = parseNumero(row[9])
    const r2 = parseNumero(row[10])
    const r3 = parseNumero(row[11])
    const r4 = parseNumero(row[12])
    const r5 = parseNumero(row[13])

    itens.push({
      linhaPlanilha: r + 1,
      lojaCodigo: lojaRaw,
      metragem,
      tipo_reajuste: tipoReajuste,
      indice_reajuste: indiceReajuste,
      percentual_reajuste: percentualReajuste,
      mes_base_reajuste: mesBaseReajuste,
      aluguel_minimo: aluguelMinimo,
      aluguel_m2_inicial: aluguelM2Inicial,
      data_inicio: dataInicio,
      data_vencimento: dataVencimento,
      data_negociacao_renovatoria: dataNegociacao,
      reajuste_1: r1,
      reajuste_2: r2,
      reajuste_3: r3,
      reajuste_4: r4,
      reajuste_5: r5,
    })
  }

  return {
    sucesso: itens.length > 0,
    itens,
    erros,
    totalLojas: itens.length,
  }
}
